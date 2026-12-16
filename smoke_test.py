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
    auth = ""

    def call(method, path, data=None, staff=False, ip="10.0.0.1"):
        raw = json.dumps(data).encode() if data else b""
        env = {}
        setup_testing_defaults(env)
        env.update(REQUEST_METHOD=method, PATH_INFO=path, CONTENT_TYPE="application/json",
                   CONTENT_LENGTH=str(len(raw)), REMOTE_ADDR=ip, **{"wsgi.input": BytesIO(raw)})
        if staff:
            env["HTTP_AUTHORIZATION"] = auth
        status = []
        answer = b"".join(app.application(env, lambda code, _: status.append(code)))
        return int(status[0].split()[0]), answer

    assert call("POST", "/api/login", {"login":"administrador", "password":"errada"})[0] == 401
    status, body = call("POST", "/api/login", {"login":"administrador", "password":"teste-local"})
    assert status == 200
    auth = "Bearer " + json.loads(body)["token"]
    for senha_invalida in ["abc12", "abc12345678", "abc-123", " abc123", "ábc123", 123456]:
        assert call("POST", "/api/users", {"login":"invalido", "name":"Invalido", "password":senha_invalida}, True)[0] == 400
    assert call("POST", "/api/users", {"login":"letras", "name":"Letras", "password":"SomLet"}, True)[0] == 201
    # Uma credencial anterior com símbolos e mais de dez caracteres continua entrando.
    legada = "senha-antiga-123"
    with app.banco() as db:
        app.executar(db, "INSERT INTO usuarios(login,nome,senha,papel) VALUES (?,?,?,?)",
                     ("legado", "Legado", app.senha_hash(legada), "equipe"))
    assert call("POST", "/api/login", {"login":"legado", "password":legada})[0] == 200
    user = {"login":"maria", "name":"Maria Silva", "password":"Equipe9A"}
    assert call("POST", "/api/users", user, True)[0] == 201
    assert call("POST", "/api/users", user, True)[0] == 409
    assert call("GET", "/api/reports", staff=True)[0] == 200
    admin_user = {"login":"gestora", "name":"Gestora", "password":"9027346018", "role":"admin"}
    status, body = call("POST", "/api/users", admin_user, True)
    assert status == 201 and json.loads(body)["initialAccessClosed"] is True
    # Com um administrador individual ativo, a senha geral deixa de valer.
    assert call("GET", "/api/reports", staff=True)[0] == 401
    assert call("POST", "/api/login", {"login":"administrador", "password":"teste-local"})[0] == 403
    status, body = call("POST", "/api/login", {"login":"maria", "password":user["password"]})
    assert status == 200
    auth = "Bearer " + json.loads(body)["token"]
    assert call("POST", "/api/users", user, True)[0] == 403
    assert call("GET", "/api/reports", staff=True)[0] == 403
    employee_auth = auth
    status, body = call("POST", "/api/login", {"login":"gestora", "password":admin_user["password"]})
    assert status == 200 and json.loads(body)["admin"] is True
    auth = "Bearer " + json.loads(body)["token"]
    assert call("GET", "/api/reports", staff=True)[0] == 200
    auth = employee_auth
    assert call("POST", "/api/catalog", {"name":"Novo impresso"})[0] == 401
    assert call("POST", "/api/catalog", {"name":"Novo impresso"}, True)[0] == 201
    assert call("POST", "/api/catalog", {"name":"NOVO IMPRESSO"}, True)[0] == 409
    catalogo = json.loads(call("GET", "/api/catalog")[1])
    assert "NOVO IMPRESSO" in catalogo and "CIRURGIA SEGURA" in catalogo and len(catalogo) == len(app.IMPRESSOS_BASE) + 1
    # Funcionário da gráfica não edita nem apaga impressos (a API recusa, não só a tela).
    assert call("POST", "/api/catalog/edit", {"name":"Novo impresso", "newName":"Outro"}, True)[0] == 403
    assert call("POST", "/api/catalog/delete", {"name":"Novo impresso"}, True)[0] == 403
    assert call("POST", "/api/catalog/delete", {"name":"Novo impresso"})[0] == 401
    auth = "Bearer " + json.loads(call("POST", "/api/login", {"login":"gestora", "password":admin_user["password"]})[1])["token"]
    assert call("POST", "/api/catalog/edit", {"name":"novo impresso", "newName":"CIRURGIA SEGURA"}, True)[0] == 409
    assert call("POST", "/api/catalog/edit", {"name":"Inexistente", "newName":"X"}, True)[0] == 404
    assert call("POST", "/api/catalog/edit", {"name":"Novo impresso", "newName":"Impresso corrigido"}, True)[0] == 200
    assert call("POST", "/api/catalog/edit", {"name":"Impresso corrigido", "newName":"IMPRESSO CORRIGIDO"}, True)[0] == 200
    assert call("POST", "/api/catalog/delete", {"name":"CIRURGIA SEGURA"}, True)[0] == 200
    assert call("POST", "/api/catalog/delete", {"name":"CIRURGIA SEGURA"}, True)[0] == 404
    catalogo = json.loads(call("GET", "/api/catalog")[1])
    assert "IMPRESSO CORRIGIDO" in catalogo and "NOVO IMPRESSO" not in catalogo and "CIRURGIA SEGURA" not in catalogo
    # A permissão não dá acesso a relatórios ou a outros usuários.
    admin_catalogo = auth
    assert call("POST", "/api/users/maria", {"manageCatalog":"sim"}, True)[0] == 400
    assert call("POST", "/api/users/maria", {"manageCatalog":True}, True)[0] == 200
    auth = employee_auth
    assert call("GET", "/api/users", staff=True)[0] == 403
    assert call("GET", "/api/reports", staff=True)[0] == 403
    assert call("POST", "/api/users/maria", {"manageCatalog":False}, True)[0] == 403
    assert call("POST", "/api/catalog", {"name":"Modelo de recepção"}, True)[0] == 201
    assert json.loads(call("POST", "/api/catalog/edit", {"name":"Modelo de recepção","newName":"Requisição revisada"}, True)[1])["name"] == "REQUISIÇÃO REVISADA"
    assert call("POST", "/api/catalog/delete", {"name":"Requisição revisada"}, True)[0] == 200
    assert json.loads(call("POST", "/api/login", {"login":"maria","password":user["password"]})[1])["manageCatalog"] is True
    auth = admin_catalogo
    assert call("POST", "/api/users/maria", {"manageCatalog":False}, True)[0] == 200
    auth = employee_auth
    assert call("POST", "/api/catalog/edit", {"name":"Impresso corrigido","newName":"Outro"}, True)[0] == 403
    auth = admin_catalogo
    # Caixa alta preserva chaves e autor, e só executa uma vez.
    with app.banco() as db:
        app.executar(db, "INSERT INTO materiais VALUES (?, ?, ?)", ("ficha avulsa fictícia","Ficha avulsa fictícia","gestora"))
        assert app.padronizar_catalogo_caixa_alta(db)
        assert app.executar(db, "SELECT nome, autor FROM materiais WHERE chave = ?", ("ficha avulsa fictícia",)).fetchone() == ("FICHA AVULSA FICTÍCIA","gestora")
        assert not app.padronizar_catalogo_caixa_alta(db)
        app.executar(db, "DELETE FROM materiais WHERE chave = ?", ("ficha avulsa fictícia",))
    # O impresso apagado não volta sozinho (a lista inicial só é gravada uma vez).
    assert "CIRURGIA SEGURA" not in json.loads(call("GET", "/api/catalog")[1])
    auth = employee_auth
    assert call("GET", "/")[0] == 200
    status, body = call("GET", "/sw.js")
    assert status == 200 and b"notificationclick" in body
    for logo in ("cor", "branca"):
        status, body = call("GET", f"/assets/logo-socorrao-{logo}.png")
        assert status == 200 and body.startswith(b"\x89PNG")
    assert call("GET", "/assets/../app.py")[0] == 404
    assert call("GET", "/api/queue")[0] == 401
    assert call("POST", "/api/orders", {"sector": "CME"})[0] == 400
    status, body = call("POST", "/api/orders", dict(sector="CME", requester="Teste",
        material="CIRURGIA SEGURA", quantity=15, needed="2026-12-11", urgent=True, reason="Reposição"))
    assert status == 201
    order = json.loads(body)
    code = order["id"]
    assert json.loads(call("GET", "/api/queue", staff=True)[1])[0]["id"] == code
    status, body = call("POST", "/api/consult", {"id": code.lower()})
    publico = json.loads(body)
    assert status == 200 and publico["id"] == code
    assert not {"serial", "version", "receivedBy", "productionStart"} & publico.keys()
    assert publico["history"][0]["actor"] is None
    path = "/api/orders/" + code + "/status"
    assert call("POST", path, {"state": "Em análise", "version": 1})[0] == 401
    assert call("POST", path, {"state": "Entregue", "version": 1}, True)[0] == 400
    confirmation = {"state":"Recebido", "version":order["version"], "confirm":True}
    status, body = call("POST", path, confirmation, True)
    assert status == 200, body
    order = json.loads(body)
    assert order["receivedBy"]["login"] == "maria"
    assert order["history"][-1]["actor"]["name"] == "Maria Silva"
    publico = json.loads(call("POST", "/api/consult", {"id": code})[1])
    assert publico["receivedBy"] == {"name": "Maria Silva"}
    assert publico["receivedAt"] == order["receivedAt"]
    assert publico["history"][-1]["actor"] == {"name": "Maria Silva"}
    assert "productionStart" not in publico
    assert call("POST", "/api/users/maria", {"historyName":"Outra pessoa"}, True)[0] == 403
    auth = admin_catalogo
    for invalido in [123, None, "X" * 61]:
        assert call("POST", "/api/users/maria", {"historyName":invalido}, True)[0] == 400
    assert call("POST", "/api/users/maria", {"name":" "}, True)[0] == 400
    status, body = call("POST", "/api/users/maria", {"name":"Maria Silva Costa", "historyName":"  Maria Costa  "}, True)
    assert status == 200, body
    conta = json.loads(body)
    assert conta == {"login":"maria", "name":"Maria Silva Costa", "historyName":"Maria Costa",
                     "role":"equipe", "active":True, "manageCatalog":False}
    assert conta in json.loads(call("GET", "/api/users", staff=True)[1])
    auth = employee_auth  # A mesma sessão usa o novo nome nas operações seguintes.
    assert call("POST", path, confirmation, True)[0] == 409
    assert call("POST", path, {"state": "Em análise", "version": order["version"]}, True)[0] == 400  # etapa removida
    for state in ["Aguardando ajuste", "Em produção", "Pronto para retirada", "Entregue"]:
        payload = dict(state=state, version=order["version"], estimate="2026-12-10",
                       recipient="Teste recebimento", deliveredQuantity=15, note="Teste de fluxo",
                       **({"printedItems": [15]} if state == "Em produção" else {}))
        status, body = call("POST", path, payload, True)
        assert status == 200, (status, body)
        order = json.loads(body)
        assert call("POST", path, payload, True)[0] == 409
    app.inicializar()
    status, body = call("POST", "/api/consult", {"id": code})
    order = json.loads(body)
    assert status == 200 and order["state"] == "Entregue"
    assert order["delivery"] == {"recipient": "Teste recebimento", "quantity": 15}
    assert len(order["history"]) == 6
    assert order["history"][1]["actor"] == {"name": "Maria Silva"}  # Registro anterior preservado.
    assert all(evento["actor"] == {"name": "Maria Costa"} for evento in order["history"][2:])
    inicio = next(evento for evento in order["history"] if evento["state"] == "Em produção")
    assert order["productionStart"] == {"name": "Maria Costa", "time": inicio["time"]}
    assert not {"serial", "version"} & order.keys()
    interno = json.loads(call("GET", "/api/queue", staff=True)[1])[0]
    assert interno["receivedBy"]["login"] == "maria" and interno["receivedBy"]["admin"] is False
    assert "serial" in interno and "version" in interno
    assert interno["history"][-1]["actor"]["name"] == "Maria Silva Costa"
    assert interno["history"][-1]["actor"]["historyName"] == "Maria Costa"
    status, body = call("POST", "/api/login", {"login":"gestora", "password":admin_user["password"]})
    auth = "Bearer " + json.loads(body)["token"]
    status, body = call("GET", "/api/reports", staff=True)
    assert status == 200 and json.loads(body)["deliveries"][0]["quantity"] == 15
    auth = employee_auth
    assert call("POST", "/api/logout", {"logout":True}, True)[0] == 200
    multi = dict(sector="CME", requester="Teste", items=[
        {"material":"AIH", "quantity":10}, {"material":"RECEITUÁRIO", "quantity":20}],
        needed="2026-12-11", urgent=False)
    status, body = call("POST", "/api/orders", multi)
    assert status == 201 and json.loads(body)["quantity"] == 30
    assert len(json.loads(body)["items"]) == 2
    status, body = call("POST", "/api/login", {"login":"gestora", "password":admin_user["password"]})
    auth = "Bearer " + json.loads(body)["token"]
    status, body = call("GET", "/api/reports", staff=True)
    rows = json.loads(body)["requests"]
    assert status == 200 and sum(row["quantity"] for row in rows) == 45
    admin_auth_reports = auth
    status, body = call("POST", "/api/login", {"login":"maria", "password":user["password"]})
    employee_auth = "Bearer " + json.loads(body)["token"]
    auth = employee_auth
    # Quantidade a imprimir: a gráfica define por item ao colocar o pedido em produção.
    multi_order = json.loads(call("POST", "/api/orders", multi)[1])
    mpath = "/api/orders/" + multi_order["id"] + "/status"
    multi_order = json.loads(call("POST", mpath, dict(state="Recebido", version=multi_order["version"], confirm=True), True)[1])
    assert call("POST", mpath, dict(state="Recebido", version=multi_order["version"], note="x", printedItems=[8, 20]), True)[0] == 400  # antes da produção
    base = dict(state="Em produção", version=multi_order["version"])
    assert call("POST", mpath, base, True)[0] == 400  # produção exige a quantidade
    assert call("POST", mpath, {**base, "printedItems": [8, None]}, True)[0] == 400  # todos os itens
    assert call("POST", mpath, {**base, "printedItems": [11, 20]}, True)[0] == 400  # acima do solicitado
    assert call("POST", mpath, {**base, "printedItems": [8]}, True)[0] == 400  # itens faltando
    status, body = call("POST", mpath, {**base, "printedItems": [8, 20]}, True)
    assert status == 200, body
    multi_order = json.loads(body)
    assert [i.get("printed") for i in multi_order["items"]] == [8, 20]
    assert "AIH: 8 de 10" in multi_order["history"][-1]["note"]
    base = dict(state="Em produção", version=multi_order["version"])
    assert call("POST", mpath, {**base, "printedItems": [8, 20]}, True)[0] == 400  # nada mudou
    status, body = call("POST", mpath, {**base, "printedItems": [8, 15]}, True)  # ajuste durante a produção
    assert status == 200 and json.loads(body)["items"][1]["printed"] == 15
    multi_order = json.loads(body)
    multi_order = json.loads(call("POST", mpath, dict(state="Pronto para retirada", version=multi_order["version"]), True)[1])
    entrega = dict(state="Entregue", version=multi_order["version"], recipient="Setor")
    assert call("POST", mpath, {**entrega, "deliveredItems": [10, 15]}, True)[0] == 400  # mais que o impresso
    status, body = call("POST", mpath, {**entrega, "deliveredItems": [8, 15]}, True)
    assert status == 200 and json.loads(body)["delivery"]["quantity"] == 23
    status, body = call("POST", "/api/consult", {"id": multi_order["id"]})
    publico = json.loads(body)
    assert [i["printed"] for i in publico["items"]] == [8, 15]
    producao = [evento for evento in publico["history"] if evento["state"] == "Em produção"]
    assert len(producao) >= 2  # o ajuste de quantidade é outro evento
    assert publico["productionStart"]["time"] == producao[0]["time"]
    auth = admin_auth_reports
    rows = json.loads(call("GET", "/api/reports", staff=True)[1])["requests"]
    assert sorted(r["printed"] for r in rows if r["id"] == multi_order["id"]) == [8, 15]
    assert all(r["printed"] is None for r in rows if r["id"] not in (code, multi_order["id"]))  # pedidos sem a informação seguem válidos
    auth = employee_auth
    assert call("POST", "/api/logout", {"logout":True}, True)[0] == 200
    assert call("GET", "/api/queue", staff=True)[0] == 401
    # Gestão da equipe: listar, trocar senha, desativar e reativar.
    status, body = call("POST", "/api/login", {"login":"gestora", "password":admin_user["password"]})
    auth = "Bearer " + json.loads(body)["token"]
    status, body = call("GET", "/api/users", staff=True)
    assert status == 200 and {u["login"] for u in json.loads(body)} == {"maria", "gestora", "letras", "legado"}
    status, body = call("POST", "/api/login", {"login":"maria", "password":user["password"]})
    maria_auth = "Bearer " + json.loads(body)["token"]
    assert call("POST", "/api/users/maria", {"password":"curta"}, True)[0] == 400
    assert call("POST", "/api/users/maria", {"password":"804731"}, True)[0] == 200
    auth, admin_auth = maria_auth, auth
    assert call("GET", "/api/queue", staff=True)[0] == 401  # sessão encerrada pela troca de senha
    assert call("GET", "/api/users", staff=True)[0] == 401
    assert call("POST", "/api/login", {"login":"maria", "password":user["password"]})[0] == 401
    status, body = call("POST", "/api/login", {"login":"maria", "password":"804731"})
    assert status == 200
    maria_auth = "Bearer " + json.loads(body)["token"]
    auth = maria_auth
    assert call("GET", "/api/users", staff=True)[0] == 403
    assert call("POST", "/api/users/gestora", {"active":False}, True)[0] == 403
    auth = admin_auth
    assert call("POST", "/api/users/gestora", {"active":False}, True)[0] == 400
    assert call("POST", "/api/users/ninguem", {"active":False}, True)[0] == 404
    status, body = call("POST", "/api/users/maria", {"active":False}, True)
    assert status == 200 and json.loads(body)["active"] is False
    auth = maria_auth
    assert call("GET", "/api/queue", staff=True)[0] == 401
    assert call("POST", "/api/login", {"login":"maria", "password":"804731"})[0] == 403
    auth = admin_auth
    assert call("POST", "/api/users/maria", {"active":True}, True)[0] == 200
    assert call("POST", "/api/login", {"login":"maria", "password":"804731"})[0] == 200
    # Limite de tentativas: 5 erros bloqueiam o usuário, mesmo com a senha certa depois.
    for _ in range(5):
        assert call("POST", "/api/login", {"login":"maria", "password":"errada"})[0] == 401
    assert call("POST", "/api/login", {"login":"maria", "password":"804731"})[0] == 429
    assert call("POST", "/api/login", {"login":"gestora", "password":admin_user["password"]})[0] == 200
    # Reativar pelo administrador libera o bloqueio.
    assert call("POST", "/api/users/maria", {"active":True}, True)[0] == 200
    assert call("POST", "/api/login", {"login":"maria", "password":"804731"})[0] == 200
    # Bloqueio por endereço após 20 erros com usuários diferentes.
    for numero in range(20):
        assert call("POST", "/api/login", {"login":f"teste{numero}", "password":"errada"}, ip="10.0.0.9")[0] == 401
    assert call("POST", "/api/login", {"login":"gestora", "password":admin_user["password"]}, ip="10.0.0.9")[0] == 429
    assert call("POST", "/api/login", {"login":"gestora", "password":admin_user["password"]})[0] == 200
    # Pedido antigo parado em "Em análise" continua avançando para produção.
    auth = admin_auth
    resposta = call("POST", "/api/orders", dict(sector="CME", requester="Teste",
        material="AIH", quantity=5, needed="2026-12-11", urgent=False))
    assert resposta[0] == 201, resposta
    antigo = json.loads(resposta[1])
    apath = "/api/orders/" + antigo["id"] + "/status"
    antigo = json.loads(call("POST", apath, dict(state="Recebido", version=antigo["version"], confirm=True), True)[1])
    with app.banco() as db:
        dados = json.loads(app.executar(db, "SELECT pedido FROM pedidos WHERE protocolo = ?", (antigo["id"],)).fetchone()[0])
        dados["state"] = "Em análise"
        app.executar(db, "UPDATE pedidos SET pedido = ? WHERE protocolo = ?", (json.dumps(dados), antigo["id"]))
    status, body = call("POST", apath, dict(state="Em produção", version=antigo["version"], printedItems=[5]), True)
    assert status == 200 and json.loads(body)["state"] == "Em produção", body
    print("Criação, consulta, autenticação, conflito, entrega e persistência validados.")

    dados_mapa = dict(sector="CME", requester="Setor de teste", needed="2026-12-20")
    for invalido in [{"quantity": 217}, {"covers": 31, "sheetsPerCover": 0},
                     {"covers": 31, "sheetsPerCover": True},
                     {"covers": 1_000_000, "sheetsPerCover": 1_000_000}]:
        status, _ = call("POST", "/api/orders", dict(dados_mapa,
            items=[{"material": "Mapa mensal internação", **invalido}]))
        assert status == 400
    status, body = call("POST", "/api/orders", dict(dados_mapa, items=[
        {"material": "Mapa mensal internação", "covers": 31, "sheetsPerCover": 6, "quantity": 1},
        {"material": "Capa do mapa mensal", "quantity": 2},
    ]))
    assert status == 201, body
    mapa = json.loads(body)
    assert mapa["quantity"] == 219
    assert mapa["items"][0]["map"] == {"covers": 31, "sheetsPerCover": 6, "sheets": 186}
    assert "map" not in mapa["items"][1]
    mapa_path = "/api/orders/" + mapa["id"] + "/status"
    mapa = json.loads(call("POST", mapa_path, dict(state="Recebido",
        version=mapa["version"], confirm=True), True)[1])
    for invalido in [210, {"covers": 32, "sheets": 178}, {"covers": 30, "sheets": 187}]:
        assert call("POST", mapa_path, dict(state="Em produção", version=mapa["version"],
            printedItems=[invalido, 2]), True)[0] == 400
    status, body = call("POST", mapa_path, dict(state="Em produção", version=mapa["version"],
        printedItems=[{"covers": 30, "sheets": 180}, 2]), True)
    assert status == 200, body
    mapa = json.loads(body)
    assert mapa["items"][0]["printed"] == 210
    assert mapa["items"][0]["printedMap"] == {"covers": 30, "sheets": 180}
    consulta = json.loads(call("POST", "/api/consult", {"id": mapa["id"]})[1])
    assert consulta["items"][0] == mapa["items"][0]
    relatorio = json.loads(call("GET", "/api/reports", staff=True)[1])
    linha_mapa = next(linha for linha in relatorio["requests"]
        if linha["id"] == mapa["id"] and linha["map"])
    assert linha_mapa["quantity"] == 217 and linha_mapa["printed"] == 210
    assert linha_mapa["map"]["sheets"] == 186 and linha_mapa["printedMap"]["sheets"] == 180
    print("Mapa misto validado: 217 solicitados, 210 produzidos, capas e folhas separadas.")
