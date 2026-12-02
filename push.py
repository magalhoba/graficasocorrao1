"""Envio de notificações Web Push (RFC 8291 + VAPID, RFC 8292) sem serviço pago.

O navegador de cada aparelho entrega a notificação mesmo com a página fechada.
Aqui só ciframos a mensagem e a entregamos ao serviço de push do navegador
(Google, Mozilla, Apple ou Microsoft). Usa apenas a biblioteca cryptography.
"""
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
import base64
import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.request

# Só aceitamos endereços dos serviços de push conhecidos, para o servidor
# nunca ser usado para chamar outros endereços.
SERVICOS_PUSH = (
    "fcm.googleapis.com", "android.googleapis.com", ".push.services.mozilla.com",
    ".notify.windows.com", ".push.apple.com",
)
TEMPO_LIMITE = 6


def b64url(dados):
    return base64.urlsafe_b64encode(dados).rstrip(b"=").decode()


def de_b64url(texto):
    return base64.urlsafe_b64decode(texto + "=" * (-len(texto) % 4))


def endereco_valido(endpoint):
    if not isinstance(endpoint, str) or len(endpoint) > 1000:
        return False
    partes = urlsplit(endpoint)
    host = (partes.hostname or "").lower()
    return partes.scheme == "https" and partes.port in (None, 443) and not partes.username and any(
        host == servico or (servico.startswith(".") and host.endswith(servico)) for servico in SERVICOS_PUSH)


def gerar_chaves():
    """Cria um par de chaves VAPID: (privada, pública), ambas em base64url."""
    from cryptography.hazmat.primitives.asymmetric import ec
    privada = ec.generate_private_key(ec.SECP256R1())
    return b64url(privada.private_numbers().private_value.to_bytes(32, "big")), chave_publica(privada)


def carregar_privada(texto):
    from cryptography.hazmat.primitives.asymmetric import ec
    return ec.derive_private_key(int.from_bytes(de_b64url(texto), "big"), ec.SECP256R1())


def chave_publica(privada):
    from cryptography.hazmat.primitives import serialization
    if isinstance(privada, str):
        privada = carregar_privada(privada)
    return b64url(privada.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))


def _hmac(chave, dados):
    return hmac.new(chave, dados, hashlib.sha256).digest()


def cifrar(mensagem, p256dh, auth, salt=None, efemera=None):
    """Cifra a mensagem para o navegador (Content-Encoding: aes128gcm, RFC 8291)."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    publica_navegador = de_b64url(p256dh)
    segredo_auth = de_b64url(auth)
    if len(publica_navegador) != 65 or len(segredo_auth) < 16:
        raise ValueError("Chaves de inscrição inválidas.")
    efemera = efemera or ec.generate_private_key(ec.SECP256R1())
    publica_servidor = efemera.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    compartilhado = efemera.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(
        ec.SECP256R1(), publica_navegador))
    prk_chave = _hmac(segredo_auth, compartilhado)
    ikm = _hmac(prk_chave, b"WebPush: info\x00" + publica_navegador + publica_servidor + b"\x01")
    salt = salt or os.urandom(16)
    prk = _hmac(salt, ikm)
    cek = _hmac(prk, b"Content-Encoding: aes128gcm\x00\x01")[:16]
    nonce = _hmac(prk, b"Content-Encoding: nonce\x00\x01")[:12]
    cifrado = AESGCM(cek).encrypt(nonce, mensagem + b"\x02", None)
    return salt + (4096).to_bytes(4, "big") + bytes([len(publica_servidor)]) + publica_servidor + cifrado


def assinatura_vapid(endpoint, privada, assunto):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature

    if isinstance(privada, str):
        privada = carregar_privada(privada)
    partes = urlsplit(endpoint)
    cabecalho = b64url(json.dumps({"typ": "JWT", "alg": "ES256"}, separators=(",", ":")).encode())
    dados = b64url(json.dumps({"aud": f"{partes.scheme}://{partes.netloc}", "exp": int(time.time()) + 12 * 3600,
                               "sub": assunto}, separators=(",", ":")).encode())
    r, s = decode_dss_signature(privada.sign(f"{cabecalho}.{dados}".encode(), ec.ECDSA(hashes.SHA256())))
    token = f"{cabecalho}.{dados}.{b64url(r.to_bytes(32, 'big') + s.to_bytes(32, 'big'))}"
    return f"vapid t={token}, k={chave_publica(privada)}"


def enviar(inscricao, mensagem, privada, assunto, ttl=86400):
    """Entrega uma mensagem. Devolve o código HTTP do serviço de push (0 = falha de rede)."""
    endpoint = inscricao["endpoint"]
    if not endereco_valido(endpoint):
        return 400
    corpo = cifrar(json.dumps(mensagem, ensure_ascii=False).encode(), inscricao["p256dh"], inscricao["auth"])
    pedido = urllib.request.Request(endpoint, data=corpo, method="POST", headers={
        "Authorization": assinatura_vapid(endpoint, privada, assunto),
        "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
        "TTL": str(ttl), "Urgency": "high",
    })
    try:
        with urllib.request.urlopen(pedido, timeout=TEMPO_LIMITE) as resposta:
            return resposta.status
    except urllib.error.HTTPError as erro:
        return erro.code
    except (urllib.error.URLError, OSError, ValueError):
        return 0


def enviar_varios(envios, privada, assunto):
    """Envia em paralelo [(inscrição, mensagem)] e devolve os endpoints que não existem mais."""
    if not envios:
        return []
    privada = carregar_privada(privada) if isinstance(privada, str) else privada
    with ThreadPoolExecutor(max_workers=min(8, len(envios))) as executor:
        codigos = list(executor.map(lambda par: enviar(par[0], par[1], privada, assunto), envios))
    # 404/410: a inscrição expirou ou foi cancelada no aparelho e pode ser apagada.
    return [inscricao["endpoint"] for (inscricao, _), codigo in zip(envios, codigos) if codigo in (404, 410)]
