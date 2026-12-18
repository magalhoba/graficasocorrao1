"""Testa as cotas de pedidos com banco isolado, sem mandar notificações reais."""
import base64
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
import os
from pathlib import Path
import tempfile
from unittest.mock import patch
from wsgiref.util import setup_testing_defaults

import app

PEDIDO = dict(sector="CME", requester="Teste fictício", material="Impresso fictício",
              quantity=1, needed="2026-12-20")
PDF = {"name": "teste.pdf", "data": base64.b64encode(b"%PDF-1.4\n%%EOF\n").decode()}


def enviar(dados, ip="192.0.2.1"):
    bruto = json.dumps(dados).encode()
    env = {}
    setup_testing_defaults(env)
    env.update(REQUEST_METHOD="POST", PATH_INFO="/api/orders", REMOTE_ADDR=ip,
               CONTENT_TYPE="application/json", CONTENT_LENGTH=str(len(bruto)),
               **{"wsgi.input": BytesIO(bruto)})
    resposta = []
    corpo = b"".join(app.application(env, lambda codigo, cab: resposta.extend((codigo, dict(cab)))))
    return int(resposta[0].split()[0]), resposta[1], json.loads(corpo)


def test_cotas_wsgiref():
    limites = dict(GRAFICA_LIMITE_PEDIDOS_IP="3", GRAFICA_LIMITE_PEDIDOS_TOTAL="6",
                   GRAFICA_LIMITE_PDFS_IP="1", GRAFICA_LIMITE_PDFS_TOTAL="2")
    with tempfile.TemporaryDirectory() as pasta, patch.dict(os.environ, limites, clear=True), \
         patch.object(app, "DB_PATH", Path(pasta) / "grafica.sqlite3"), \
         patch.object(app.time, "time", return_value=18000) as agora:
        app.inicializar()
        assert enviar({**PEDIDO, "pdf": PDF})[0] == 201
        assert enviar({**PEDIDO, "pdf": PDF})[0] == 429
        assert enviar(PEDIDO)[0] == 201
        status, cab, corpo = enviar(PEDIDO)
        assert status == 429 and cab["Retry-After"] == "3600" and "solicitações" in corpo["error"]
        assert enviar({**PEDIDO, "pdf": PDF}, "192.0.2.2")[0] == 201
        assert enviar({**PEDIDO, "pdf": PDF}, "192.0.2.3")[0] == 429
        assert enviar({}, "192.0.2.3")[0] == 400
        assert enviar(PEDIDO, "192.0.2.4")[0] == 429
        with app.banco() as db:
            assert db.execute("SELECT COUNT(*) FROM pedidos").fetchone()[0] == 3
            assert db.execute("SELECT COUNT(*) FROM arquivos").fetchone()[0] == 2
        agora.return_value += 3600
        with ThreadPoolExecutor(6) as pool:
            codigos = list(pool.map(lambda _: enviar(PEDIDO)[0], range(6)))
        assert sorted(codigos) == [201, 201, 201, 429, 429, 429], codigos


def test_endereco_usa_apenas_proxy_confiavel():
    env = dict(REMOTE_ADDR="192.0.2.10", HTTP_X_REAL_IP="192.0.2.11",
               HTTP_X_FORWARDED_FOR="192.0.2.12", HTTP_X_VERCEL_FORWARDED_FOR="192.0.2.13")
    with patch.dict(os.environ, {}, clear=True):
        assert app.endereco(env) == "192.0.2.10"
    with patch.dict(os.environ, {"VERCEL": "1"}, clear=True):
        assert app.endereco(env) == "192.0.2.13"
        assert app.endereco(dict(env, HTTP_X_VERCEL_FORWARDED_FOR="")) == "192.0.2.12"
        assert app.endereco(dict(env, HTTP_X_VERCEL_FORWARDED_FOR="inválido")) == "192.0.2.10"


if __name__ == "__main__":
    test_cotas_wsgiref()
    test_endereco_usa_apenas_proxy_confiavel()
    print("Cotas e endereços verificados.")
