"""Testa o ponto de entrada Flask (main.py) com o cliente de teste do Flask.

Execute com: python3 test_main.py
"""

import json
import os
from pathlib import Path
import tempfile

import app as aplicacao
from main import app

with tempfile.TemporaryDirectory() as pasta:
    os.environ.pop("DATABASE_URL", None)
    os.environ.pop("POSTGRES_URL", None)
    os.environ.pop("VERCEL", None)
    os.environ["GRAFICA_SENHA_EQUIPE"] = "teste-local"
    aplicacao.DB_PATH = Path(pasta) / "grafica.sqlite3"
    aplicacao.inicializar()
    cliente = app.test_client()

    def chamar(metodo, caminho, dados=None, token=None):
        headers = {"Authorization": "Bearer " + token} if token else {}
        resposta = cliente.open(caminho, method=metodo, json=dados, headers=headers)
        return resposta.status_code, resposta

    # Página inicial vem de app.py (mesmo HTML e cabeçalhos de segurança).
    status, resposta = chamar("GET", "/")
    assert status == 200 and resposta.mimetype == "text/html"
    assert resposta.data == (aplicacao.ROOT / "index.html").read_bytes()
    assert "frame-ancestors 'none'" in resposta.headers["Content-Security-Policy"]
    for rota, mime in [("/assets/grafica.css", "text/css"), ("/assets/grafica.js", "text/javascript")]:
        status, asset = chamar("GET", rota)
        assert status == 200 and asset.mimetype == mime and asset.data
        assert asset.headers["X-Content-Type-Options"] == "nosniff"
        assert rota.encode() in resposta.data


    assert chamar("GET", "/api/health")[0] == 200
    assert chamar("GET", "/api/catalog")[0] == 200

    # Rotas desconhecidas e métodos não tratados chegam a app.py, que responde em JSON.
    for metodo, caminho in [("GET", "/api/nao-existe"), ("GET", "/qualquer/coisa"),
                            ("DELETE", "/api/orders"), ("PUT", "/api/catalog"),
                            ("OPTIONS", "/api/login")]:
        status, resposta = chamar(metodo, caminho)
        assert status == 404, (metodo, caminho, status)
        assert resposta.is_json and "error" in resposta.get_json(), (metodo, caminho)

    # Corpo JSON e cabeçalho de autorização são repassados intactos.
    assert chamar("POST", "/api/login", {"login": "administrador", "password": "errada"})[0] == 401
    status, resposta = chamar("POST", "/api/login", {"login": "administrador", "password": "teste-local"})
    assert status == 200
    token = resposta.get_json()["token"]
    assert chamar("GET", "/api/queue")[0] == 401
    assert chamar("GET", "/api/queue", token=token)[0] == 200
    assert chamar("GET", "/api/reports", token=token)[0] == 200
    usuario = {"login": "joana", "name": "Joana", "password": "Equipe9A"}
    assert chamar("POST", "/api/users", usuario, token)[0] == 201
    assert chamar("POST", "/api/catalog", {"name": "Impresso via Flask"}, token)[0] == 201

    # Fluxo de pedido, incluindo a rota com parâmetro no caminho.
    pedido = dict(sector="CME", requester="Teste", material="AIH", quantity=5,
                  needed="2026-12-11", urgent=False)
    status, resposta = chamar("POST", "/api/orders", pedido)
    assert status == 201
    criado = resposta.get_json()
    status, resposta = chamar("POST", "/api/consult", {"id": criado["id"]})
    assert status == 200 and resposta.get_json()["id"] == criado["id"]
    caminho = "/api/orders/" + criado["id"] + "/status"
    confirmacao = {"state": "Recebido", "version": criado["version"], "confirm": True}
    assert chamar("POST", caminho, confirmacao)[0] == 401
    assert chamar("POST", caminho, confirmacao, token)[0] == 200
    assert chamar("POST", caminho, confirmacao, token)[0] == 409
    assert chamar("POST", "/api/logout", {"logout": True}, token)[0] == 200
    assert chamar("GET", "/api/queue", token=token)[0] == 401

    print("main.py repassa todas as rotas para app.py pelo Flask.")
