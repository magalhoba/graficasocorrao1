import base64
from io import BytesIO
import json
import os
from pathlib import Path
import tempfile
from wsgiref.util import setup_testing_defaults

import app

with tempfile.TemporaryDirectory() as pasta:
    app.DB_PATH = Path(pasta) / "grafica.sqlite3"
    app.inicializar()
    os.environ["GRAFICA_SENHA_EQUIPE"] = "teste-local"
    auth = "Basic " + base64.b64encode(b"grafica:teste-local").decode()

    def call(method, path, data=None, staff=False):
        raw = json.dumps(data).encode() if data else b""
        env = {}
        setup_testing_defaults(env)
        env.update(REQUEST_METHOD=method, PATH_INFO=path, CONTENT_TYPE="application/json",
                   CONTENT_LENGTH=str(len(raw)), **{"wsgi.input": BytesIO(raw)})
        if staff:
            env["HTTP_AUTHORIZATION"] = auth
        status = []
        answer = b"".join(app.application(env, lambda code, _: status.append(code)))
        return int(status[0].split()[0]), answer

    assert call("GET", "/")[0] == 200
    assert call("GET", "/api/queue")[0] == 401
    assert call("POST", "/api/orders", {"sector": "CME"})[0] == 400
    status, body = call("POST", "/api/orders", dict(sector="CME", requester="Teste",
        material="CIRURGIA SEGURA", quantity=15, needed="2026-12-11", urgent=True, reason="Reposição"))
    assert status == 201
    order = json.loads(body)
    code = order["id"]
    assert json.loads(call("GET", "/api/queue", staff=True)[1])[0]["id"] == code
    assert call("POST", "/api/consult", {"id": code.lower()})[0] == 200
    path = "/api/orders/" + code + "/status"
    assert call("POST", path, {"state": "Em análise", "version": 1})[0] == 401
    assert call("POST", path, {"state": "Entregue", "version": 1}, True)[0] == 400
    for state in ["Em análise", "Aguardando ajuste", "Em análise", "Em produção", "Pronto para retirada", "Entregue"]:
        payload = dict(state=state, version=order["version"], estimate="2026-12-10",
                       recipient="Teste recebimento", deliveredQuantity=15, note="Teste de fluxo")
        status, body = call("POST", path, payload, True)
        assert status == 200, (status, body)
        order = json.loads(body)
        assert call("POST", path, payload, True)[0] == 409
    app.inicializar()
    status, body = call("POST", "/api/consult", {"id": code})
    order = json.loads(body)
    assert status == 200 and order["state"] == "Entregue"
    assert order["delivery"]["quantity"] == 15 and len(order["history"]) == 7
    print("Criação, consulta, autenticação, conflito, entrega e persistência validados.")
