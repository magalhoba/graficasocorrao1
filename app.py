"""Aplicação WSGI da gráfica, com persistência central em SQLite."""
from argparse import ArgumentParser
from contextlib import closing
from datetime import date
from pathlib import Path
import base64
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from wsgiref.simple_server import make_server

ROOT = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("GRAFICA_DB", ROOT / "dados" / "grafica.sqlite3"))
TRANSICOES = {
    "Recebido": ["Em análise"],
    "Em análise": ["Aguardando ajuste", "Em produção"],
    "Aguardando ajuste": ["Em análise"],
    "Em produção": ["Aguardando ajuste", "Pronto para retirada"],
    "Pronto para retirada": ["Entregue"],
    "Entregue": [],
}


class Erro(Exception):
    def __init__(self, status, mensagem):
        self.status = status
        self.mensagem = mensagem


def conectar():
    return sqlite3.connect(DB_PATH, timeout=8)


def inicializar():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with closing(conectar()) as db, db:
        db.execute("PRAGMA journal_mode = WAL")
        db.execute("""CREATE TABLE IF NOT EXISTS pedidos (
            serial INTEGER PRIMARY KEY, protocolo TEXT UNIQUE NOT NULL,
            pedido TEXT NOT NULL CHECK (json_valid(pedido))
        )""")


def texto(dados, chave, limite, obrigatorio=False):
    valor = dados.get(chave, "")
    if isinstance(valor, str):
        valor = valor.strip()
        if len(valor) <= limite and (valor or not obrigatorio):
            return valor
    raise Erro("400 Bad Request", "Preencha o campo " + chave + " corretamente.")


def data(dados, chave, obrigatorio=False):
    valor = texto(dados, chave, 10, obrigatorio)
    if not valor:
        return valor
    try:
        if date.fromisoformat(valor).isoformat() == valor:
            return valor
    except ValueError:
        pass
    raise Erro("400 Bad Request", "Informe uma data válida.")


def quantidade(valor, maximo):
    if type(valor) is not int or not 1 <= valor <= maximo:
        raise Erro("400 Bad Request", "Informe uma quantidade válida.")
    return valor


def corpo(environ):
    try:
        tamanho = int(environ.get("CONTENT_LENGTH") or 0)
        if environ.get("CONTENT_TYPE", "").split(";")[0] != "application/json" or not 0 < tamanho <= 16_384:
            raise ValueError
        resultado = json.loads(environ["wsgi.input"].read(tamanho))
        if not isinstance(resultado, dict):
            raise ValueError
        return resultado
    except (ValueError, UnicodeError):
        raise Erro("400 Bad Request", "Dados inválidos ou acima do tamanho permitido.") from None


def equipe(environ):
    senha = os.environ.get("GRAFICA_SENHA_EQUIPE", "")
    if not senha:
        raise Erro("503 Service Unavailable", "Configure a senha da equipe no servidor.")
    esperado = "Basic " + base64.b64encode(("grafica:" + senha).encode()).decode()
    if not hmac.compare_digest(environ.get("HTTP_AUTHORIZATION", "").encode(), esperado.encode()):
        raise Erro("401 Unauthorized", "Confira a senha da equipe da gráfica.")


def evento(estado, nota=""):
    return {"state": estado, "note": nota, "time": time.time_ns() // 1_000_000}


def buscar(db, protocolo):
    linha = db.execute("SELECT serial, pedido FROM pedidos WHERE protocolo = ?", (protocolo,)).fetchone()
    if linha is None:
        raise Erro("404 Not Found", "Protocolo não encontrado.")
    return {"serial": linha[0], **json.loads(linha[1])}


def registrar(db, dados):
    urgente = dados.get("urgent", False)
    if type(urgente) is not bool:
        raise Erro("400 Bad Request", "Urgência inválida.")
    pedido = {
        "id": "GRA-" + secrets.token_hex(8).upper(), "version": 1,
        "sector": texto(dados, "sector", 100, True), "requester": texto(dados, "requester", 100, True),
        "material": texto(dados, "material", 160, True),
        "quantity": quantidade(dados.get("quantity"), 1_000_000),
        "needed": data(dados, "needed", True), "specs": texto(dados, "specs", 500),
        "urgent": urgente, "reason": texto(dados, "reason", 400, True) if urgente else "",
        "state": "Recebido", "estimate": "", "history": [evento("Recebido")],
    }
    cursor = db.execute("INSERT INTO pedidos(protocolo, pedido) VALUES (?, ?)",
                        (pedido["id"], json.dumps(pedido, ensure_ascii=False)))
    return {"serial": cursor.lastrowid, **pedido}


def atualizar(db, protocolo, dados):
    db.execute("BEGIN IMMEDIATE")
    pedido = buscar(db, protocolo)
    if type(dados.get("version")) is not int or dados["version"] != pedido["version"]:
        raise Erro("409 Conflict", "O pedido mudou. Atualize a fila e tente novamente.")
    etapa = texto(dados, "state", 35, True)
    anterior = pedido["state"]
    if anterior == "Entregue" or etapa not in [anterior, *TRANSICOES[anterior]]:
        raise Erro("400 Bad Request", "Etapa inválida para este pedido.")
    previsao = data(dados, "estimate")
    nota = texto(dados, "note", 400, etapa == "Aguardando ajuste" and etapa != anterior)
    if etapa == anterior and previsao == pedido["estimate"] and not nota:
        raise Erro("400 Bad Request", "Nenhuma alteração para salvar.")
    if etapa == "Entregue":
        pedido["delivery"] = {
            "recipient": texto(dados, "recipient", 100, True),
            "quantity": quantidade(dados.get("deliveredQuantity"), pedido["quantity"]),
        }
    if previsao != pedido["estimate"]:
        texto_previsao = "Previsão: " + ("/".join(reversed(previsao.split("-"))) if previsao else "a definir")
        nota = " · ".join(filter(None, [nota, texto_previsao]))
    pedido.update(state=etapa, estimate=previsao, version=pedido["version"] + 1)
    pedido["history"].append(evento(etapa, nota))
    serial = pedido.pop("serial")
    db.execute("UPDATE pedidos SET pedido = ? WHERE protocolo = ?",
               (json.dumps(pedido, ensure_ascii=False), protocolo))
    return {"serial": serial, **pedido}


def api(environ, metodo, caminho):
    with closing(conectar()) as db, db:
        if metodo == "POST" and caminho == "/api/orders":
            return "201 Created", registrar(db, corpo(environ))
        if metodo == "POST" and caminho == "/api/consult":
            protocolo = texto(corpo(environ), "id", 40, True).upper()
            return "200 OK", buscar(db, protocolo)
        if metodo == "GET" and caminho == "/api/queue":
            equipe(environ)
            return "200 OK", [{"serial": row[0], **json.loads(row[1])} for row in db.execute(
                "SELECT serial, pedido FROM pedidos ORDER BY serial"
            )]
        correspondencia = re.fullmatch(r"/api/orders/(GRA-[A-F0-9]{16})/status", caminho)
        if metodo == "POST" and correspondencia:
            equipe(environ)
            return "200 OK", atualizar(db, correspondencia[1], corpo(environ))
    raise Erro("404 Not Found", "Endereço não encontrado.")


def application(environ, start_response):
    metodo, caminho = environ["REQUEST_METHOD"], environ.get("PATH_INFO", "")
    tipo = "application/json; charset=utf-8"
    try:
        if metodo == "GET" and caminho == "/":
            status = "200 OK"
            tipo = "text/html; charset=utf-8"
            resposta = (ROOT / "index.html").read_bytes()
        else:
            status, objeto = api(environ, metodo, caminho)
            resposta = json.dumps(objeto, ensure_ascii=False).encode()
    except Erro as erro:
        status = erro.status
        resposta = json.dumps({"error": erro.mensagem}, ensure_ascii=False).encode()
    except sqlite3.OperationalError:
        status = "503 Service Unavailable"
        resposta = json.dumps({"error": "Banco indisponível. Tente novamente."}).encode()
    start_response(status, [
        ("Content-Type", tipo), ("Content-Length", str(len(resposta))), ("Cache-Control", "no-store"),
        ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer"),
        ("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"),
    ])
    return [resposta]


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--init-only", action="store_true")
    args = parser.parse_args()
    inicializar()
    if not args.init_only:
        with make_server("127.0.0.1", args.port, application) as servidor:
            print(f"Teste local em http://127.0.0.1:{args.port}", flush=True)
            servidor.serve_forever()
