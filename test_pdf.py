"""Teste do PDF enviado junto com o pedido: python3 test_pdf.py"""
import base64
from io import BytesIO
import json
import os
from pathlib import Path
import tempfile
from wsgiref.util import setup_testing_defaults

import app

PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"

with tempfile.TemporaryDirectory() as pasta:
    app.DB_PATH = Path(pasta) / "grafica.sqlite3"
    app.inicializar()
    os.environ["GRAFICA_SENHA_EQUIPE"] = "teste-local"

    def call(method, path, data=None, auth="", query=""):
        raw = json.dumps(data).encode() if data else b""
        env = {}
        setup_testing_defaults(env)
        env.update(REQUEST_METHOD=method, PATH_INFO=path, QUERY_STRING=query, CONTENT_TYPE="application/json",
                   CONTENT_LENGTH=str(len(raw)), REMOTE_ADDR="10.0.0.9", **{"wsgi.input": BytesIO(raw)})
        if auth:
            env["HTTP_AUTHORIZATION"] = auth
        status, headers = [], []
        answer = b"".join(app.application(env, lambda code, h: (status.append(code), headers.extend(h))))
        return int(status[0].split()[0]), answer, dict(headers)

    base = dict(sector="CME", requester="Teste", items=[{"material": "Folheto novo", "quantity": 10}],
                needed="2026-12-20", urgent=False)

    # Arquivo que não é PDF, base64 inválido e arquivo grande demais são recusados.
    assert call("POST", "/api/orders", {**base, "pdf": {"name": "x.pdf", "data": base64.b64encode(b"GIF89a").decode()}})[0] == 400
    assert call("POST", "/api/orders", {**base, "pdf": {"name": "x.pdf", "data": "@@@"}})[0] == 400
    grande = base64.b64encode(b"%PDF-" + b"0" * app.LIMITE_PDF).decode()
    assert call("POST", "/api/orders", {**base, "pdf": {"name": "x.pdf", "data": grande}})[0] == 413

    # Pedido sem PDF continua igual.
    status, body, _ = call("POST", "/api/orders", base)
    assert status == 201 and "attachment" not in json.loads(body)

    status, body, _ = call("POST", "/api/orders", {**base, "pdf": {"name": "Modelo/do\nsetor", "data": base64.b64encode(PDF).decode()}})
    assert status == 201, body
    pedido = json.loads(body)
    assert pedido["attachment"] == {"name": "Modelo do setor.pdf", "size": len(PDF)}
    # Consulta pública mostra só nome e tamanho, sem link para abrir.
    consulta = json.loads(call("POST", "/api/consult", {"id": pedido["id"]})[1])
    assert "url" not in consulta["attachment"]

    token = json.loads(call("POST", "/api/login", {"login": "administrador", "password": "teste-local"})[1])["token"]
    fila = json.loads(call("GET", "/api/queue", auth="Bearer " + token)[1])
    url = next(p for p in fila if p["id"] == pedido["id"])["attachment"]["url"]
    caminho, query = url.split("?")
    status, body, headers = call("GET", caminho, query=query)
    assert status == 200 and body == PDF
    assert headers["Content-Type"] == "application/pdf" and headers["Content-Disposition"].startswith("inline;")
    assert "Content-Security-Policy" not in headers

    # Sem assinatura válida, ou com link vencido, o PDF não abre.
    assert call("GET", caminho)[0] == 403
    assert call("GET", caminho, query=query.replace("s=", "s=0"))[0] == 403
    vencido = 1000
    assinatura = app.assinatura_pdf
    with app.banco() as db:
        segredo = app.segredo_links(db)
    assert call("GET", caminho, query=f"e={vencido}&s={assinatura(segredo, pedido['id'], vencido)}")[0] == 403
    # Link de um pedido não abre o PDF de outro.
    outro = json.loads(call("POST", "/api/orders", base)[1])["id"]
    assert call("GET", f"/api/orders/{outro}/pdf", query=query)[0] == 403

    # A movimentação do pedido mantém o anexo e devolve o link para a equipe.
    status, body, _ = call("POST", f"/api/orders/{pedido['id']}/status",
                           dict(state="Recebido", version=pedido["version"], confirm=True), auth="Bearer " + token)
    assert status == 200 and json.loads(body)["attachment"]["url"].startswith(f"/api/orders/{pedido['id']}/pdf?")
    print("PDF do pedido validado: envio, limites, link assinado e visualização pela equipe.")
