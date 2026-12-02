"""Testa as notificações push sem acessar a internet.

Execute com: python3 test_push.py
"""

import json
import os
from pathlib import Path
import tempfile

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature

import app as aplicacao
import push

# 1) Cifragem conferida com o exemplo oficial da RFC 8291 (apêndice A).
efemera = push.carregar_privada("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")
assert push.chave_publica(efemera) == "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"
cifrado = push.cifrar(b"When I grow up, I want to be a watermelon",
                      "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
                      "BTBZMqHH6r4Tts7J_aSIgg", salt=push.de_b64url("DGv6ra1nlYgDCS1FRnbzlw"), efemera=efemera)
assert push.b64url(cifrado) == (
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_"
    "yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"), push.b64url(cifrado)

# 2) Assinatura VAPID (JWT ES256) válida para a chave pública anunciada.
privada, publica = push.gerar_chaves()
cabecalho = push.assinatura_vapid("https://fcm.googleapis.com/fcm/send/abc", privada, "mailto:teste@example.com")
token, chave = cabecalho.removeprefix("vapid t=").split(", k=")
assert chave == publica
partes = token.split(".")
dados = json.loads(push.de_b64url(partes[1]))
assert dados["aud"] == "https://fcm.googleapis.com" and dados["sub"] == "mailto:teste@example.com"
assinatura = push.de_b64url(partes[2])
ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), push.de_b64url(publica)).verify(
    encode_dss_signature(int.from_bytes(assinatura[:32], "big"), int.from_bytes(assinatura[32:], "big")),
    f"{partes[0]}.{partes[1]}".encode(), ec.ECDSA(hashes.SHA256()))

# 3) Só endereços de serviços de push conhecidos são aceitos.
assert push.endereco_valido("https://fcm.googleapis.com/fcm/send/x")
assert push.endereco_valido("https://updates.push.services.mozilla.com/wpush/v2/x")
assert push.endereco_valido("https://web.push.apple.com/abc")
assert not push.endereco_valido("http://fcm.googleapis.com/fcm/send/x")
assert not push.endereco_valido("https://fcm.googleapis.com.exemplo.com/x")
assert not push.endereco_valido("https://169.254.169.254/latest")
assert not push.endereco_valido("https://evil.com@fcm.googleapis.com/x")


# 4) Fluxo completo pela API, com um serviço de push simulado.
class Aparelho:
    """Simula um navegador inscrito: guarda as chaves e decifra o que recebe."""

    def __init__(self, nome):
        self.chave = ec.generate_private_key(ec.SECP256R1())
        self.auth = os.urandom(16)
        self.endpoint = "https://fcm.googleapis.com/fcm/send/" + nome
        self.recebidas = []

    def inscricao(self):
        publica_aparelho = self.chave.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        return {"endpoint": self.endpoint, "keys": {"p256dh": push.b64url(publica_aparelho), "auth": push.b64url(self.auth)}}

    def decifrar(self, corpo):
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        salt, tamanho = corpo[:16], corpo[20]
        publica_servidor, cifrado = corpo[21:21 + tamanho], corpo[21 + tamanho:]
        publica_aparelho = self.chave.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        compartilhado = self.chave.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), publica_servidor))
        ikm = push._hmac(push._hmac(self.auth, compartilhado), b"WebPush: info\x00" + publica_aparelho + publica_servidor + b"\x01")
        prk = push._hmac(salt, ikm)
        texto = AESGCM(push._hmac(prk, b"Content-Encoding: aes128gcm\x00\x01")[:16]).decrypt(
            push._hmac(prk, b"Content-Encoding: nonce\x00\x01")[:12], cifrado, None)
        return json.loads(texto[:-1])


aparelhos = {}
expirados = set()


class Resposta:
    status = 201

    def __enter__(self):
        return self

    def __exit__(self, *erro):
        return False


def urlopen_simulado(pedido, timeout=None):
    assert pedido.get_header("Content-encoding") == "aes128gcm"
    assert pedido.get_header("Authorization").startswith("vapid t=")
    if pedido.full_url in expirados:
        import urllib.error
        raise urllib.error.HTTPError(pedido.full_url, 410, "Gone", {}, None)
    aparelho = aparelhos[pedido.full_url]
    aparelho.recebidas.append(aparelho.decifrar(pedido.data))
    return Resposta()


push.urllib.request.urlopen = urlopen_simulado

with tempfile.TemporaryDirectory() as pasta:
    for variavel in ("DATABASE_URL", "POSTGRES_URL", "VERCEL", "GRAFICA_VAPID_PRIVADA"):
        os.environ.pop(variavel, None)
    os.environ["GRAFICA_SENHA_EQUIPE"] = "teste-local"
    aplicacao.DB_PATH = Path(pasta) / "grafica.sqlite3"
    aplicacao.inicializar()

    def chamar(metodo, caminho, dados=None, token=None):
        corpo = json.dumps(dados).encode() if dados is not None else b""
        environ = {"REQUEST_METHOD": metodo, "PATH_INFO": caminho, "CONTENT_LENGTH": str(len(corpo)),
                   "CONTENT_TYPE": "application/json", "wsgi.input": __import__("io").BytesIO(corpo),
                   "HTTP_HOST": "grafica.example.com", "HTTP_X_FORWARDED_PROTO": "https"}
        if token:
            environ["HTTP_AUTHORIZATION"] = "Bearer " + token
        resultado = {}
        resposta = b"".join(aplicacao.application(environ, lambda status, cab: resultado.update(status=status, cab=dict(cab))))
        return int(resultado["status"][:3]), json.loads(resposta) if resultado["cab"]["Content-Type"].startswith("application/json") else resposta

    # Manifest, ícones e service worker servidos para o app instalável.
    status, manifesto = chamar("GET", "/manifest.webmanifest")
    manifesto = json.loads(manifesto)
    assert status == 200 and manifesto["display"] == "standalone" and len(manifesto["icons"]) == 3
    for icone in manifesto["icons"]:
        assert chamar("GET", icone["src"])[0] == 200, icone
    assert chamar("GET", "/apple-touch-icon.png")[0] == 200
    assert b"addEventListener('push'" in chamar("GET", "/sw.js")[1]

    # A chave pública é criada uma vez e fica guardada no banco.
    status, chave1 = chamar("GET", "/api/push/key")
    assert status == 200 and len(push.de_b64url(chave1["publicKey"])) == 65
    assert chamar("GET", "/api/push/key")[1] == chave1

    token = chamar("POST", "/api/login", {"login": "administrador", "password": "teste-local"})[1]["token"]
    assert chamar("POST", "/api/users", {"login": "joana", "name": "Joana", "password": "senha-individual-123"}, token)[0] == 201
    assert chamar("POST", "/api/users", {"login": "pedro", "name": "Pedro", "password": "senha-individual-456"}, token)[0] == 201
    token_joana = chamar("POST", "/api/login", {"login": "joana", "password": "senha-individual-123"})[1]["token"]
    token_pedro = chamar("POST", "/api/login", {"login": "pedro", "password": "senha-individual-456"})[1]["token"]

    equipe_joana, equipe_pedro, setor, setor_antigo = (Aparelho(n) for n in ("joana", "pedro", "setor", "antigo"))
    for aparelho in (equipe_joana, equipe_pedro, setor, setor_antigo):
        aparelhos[aparelho.endpoint] = aparelho

    # Inscrição da equipe exige login e endereço de serviço de push válido.
    assert chamar("POST", "/api/push/team", {"subscription": equipe_joana.inscricao()})[0] == 401
    ruim = equipe_joana.inscricao() | {"endpoint": "https://exemplo.com/push"}
    assert chamar("POST", "/api/push/team", {"subscription": ruim}, token_joana)[0] == 400
    assert chamar("POST", "/api/push/team", {"subscription": equipe_joana.inscricao()}, token_joana)[0] == 200
    assert chamar("POST", "/api/push/team", {"subscription": equipe_pedro.inscricao()}, token_pedro)[0] == 200
    assert chamar("POST", "/api/push/status", {"endpoint": equipe_joana.endpoint})[1]["team"] is True

    # Pedido novo avisa a equipe, mesmo sem ninguém com a página aberta.
    pedido = dict(sector="CME", requester="Teste", items=[{"material": "AIH", "quantity": 5}, {"material": "APAC", "quantity": 2}],
                  needed="2026-12-11", urgent=True, reason="Falta no setor")
    status, criado = chamar("POST", "/api/orders", pedido)
    assert status == 201
    for aparelho in (equipe_joana, equipe_pedro):
        aviso = aparelho.recebidas[-1]
        assert aviso["title"] == "URGENTE · Novo pedido na gráfica" and aviso["body"] == "CME: AIH e mais 1", aviso
        assert aviso["url"] == "/?fila" and aviso["kind"] == "team"
    assert not setor.recebidas

    # Conta desativada para de receber; aparelho que desligou também.
    assert chamar("POST", "/api/users/pedro", {"active": False}, token)[0] == 200
    assert chamar("POST", "/api/push/stop", {"endpoint": equipe_joana.endpoint, "team": True})[1]["team"] is False
    chamar("POST", "/api/orders", dict(pedido, urgent=False, reason=""))
    assert len(equipe_pedro.recebidas) == 1 and len(equipe_joana.recebidas) == 1
    assert chamar("POST", "/api/push/team", {"subscription": equipe_joana.inscricao()}, token_joana)[0] == 200

    # Setor acompanha o protocolo e é avisado a cada mudança.
    assert chamar("POST", "/api/push/follow", {"id": "GRA-0000000000000000", "subscription": setor.inscricao()})[0] == 404
    status, situacao = chamar("POST", "/api/push/follow", {"id": criado["id"].lower(), "subscription": setor.inscricao()})
    assert status == 200 and situacao["protocols"] == [criado["id"]] and situacao["team"] is False
    assert chamar("POST", "/api/push/follow", {"id": criado["id"], "subscription": setor_antigo.inscricao()})[0] == 200
    expirados.add(setor_antigo.endpoint)

    caminho = "/api/orders/" + criado["id"] + "/status"
    versao = criado["version"]

    def mudar(dados):
        global versao
        status, resposta = chamar("POST", caminho, {"version": versao, **dados}, token_joana)
        assert status == 200, resposta
        versao = resposta["version"]
        return setor.recebidas[-1]

    aviso = mudar({"state": "Recebido", "confirm": True})
    assert aviso["title"] == "A gráfica recebeu seu pedido" and aviso["url"] == "/?protocolo=" + criado["id"], aviso
    assert aviso["tag"] == criado["id"] and aviso["kind"] == "order"
    # O aparelho com inscrição expirada (410) foi removido automaticamente.
    assert chamar("POST", "/api/push/status", {"endpoint": setor_antigo.endpoint})[1]["protocols"] == []
    aviso = mudar({"state": "Em produção", "printedItems": [5, 2]})
    assert aviso["title"] == "Seu pedido está em produção", aviso
    aviso = mudar({"state": "Em produção", "estimate": "2026-12-10"})
    assert aviso["title"] == "A previsão do seu pedido mudou" and "10/12/2026" in aviso["body"], aviso
    aviso = mudar({"state": "Aguardando ajuste", "note": "Enviar o modelo atualizado"})
    assert aviso["title"] == "A gráfica precisa de um ajuste no seu pedido" and "Enviar o modelo" in aviso["body"], aviso
    mudar({"state": "Em produção", "printedItems": [5, 2]})
    aviso = mudar({"state": "Pronto para retirada"})
    assert aviso["title"] == "Seu pedido está pronto para retirada" and "retirar" in aviso["body"], aviso
    aviso = mudar({"state": "Entregue", "recipient": "Maria", "deliveredItems": [5, 2]})
    assert aviso["title"] == "Seu pedido foi entregue", aviso
    # Depois da entrega o aparelho deixa de acompanhar o pedido.
    assert chamar("POST", "/api/push/status", {"endpoint": setor.endpoint})[1]["protocols"] == []
    assert chamar("POST", "/api/push/follow", {"id": criado["id"], "subscription": setor.inscricao()})[0] == 400
    assert len(equipe_joana.recebidas) == 1, "a equipe não recebe os avisos do setor"

    # Teste de aviso pela tela de Ajustes.
    assert chamar("POST", "/api/push/test", {"endpoint": equipe_joana.endpoint}, token_joana)[0] == 200
    assert equipe_joana.recebidas[-1]["kind"] == "test"

    # Falha no serviço de push não impede o pedido de ser registrado.
    push.urllib.request.urlopen = lambda *a, **k: (_ for _ in ()).throw(OSError("sem rede"))
    assert chamar("POST", "/api/orders", pedido)[0] == 201

    print("PWA e notificações push validados: equipe, setor, expiração e cifragem RFC 8291.")
