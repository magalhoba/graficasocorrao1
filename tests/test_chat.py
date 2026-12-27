import base64
import hashlib
import time

import app
from main import app as web


def test_acesso_chat_e_pdf(tmp_path, monkeypatch):
    for name in ("DATABASE_URL", "POSTGRES_URL", "VERCEL"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(app, "DB_PATH", tmp_path / "teste.db")
    monkeypatch.setenv("GRAFICA_SENHA_EQUIPE", "teste-local")
    app.inicializar()
    client = web.test_client()
    data = dict(sector="Setor fictício", requester="Teste", material="Teste", quantity=8,
                needed="2030-12-12", pdf=dict(name="teste.pdf", data=base64.b64encode(b"%PDF-1.4").decode()))
    order = client.post("/api/orders", json=data).json
    pid, key = order["id"], order["chatKey"]
    with app.banco() as db:
        assert db.execute("SELECT digest FROM chat_acesso").fetchone()[0] == hashlib.sha256(key.encode()).hexdigest()
        assert key not in db.execute("SELECT pedido FROM pedidos").fetchone()[0]
    token = client.post("/api/login", json=dict(login="administrador", password="teste-local")).json["token"]
    staff = {"Authorization": "Bearer " + token}

    def chat(headers=None, **payload):
        return client.post("/api/chat", json={"id": pid, **payload}, headers=headers)

    assert chat().status_code == 403
    assert chat(key=client.post("/api/orders", json=data).json["chatKey"]).status_code == 403
    assert chat(key=key, private=True, message="restrita").status_code == 403
    assert client.get(chat(key=key, message="Olá").json["pdf"]).data == b"%PDF-1.4"
    assert len(chat(staff, private=True, message="restrita").json["messages"]) == 2
    assert [m["text"] for m in chat(key=key).json["messages"]] == ["Olá"]
    public = client.post("/api/consult", json={"id": pid}).get_data(as_text=True)
    assert all(value not in public for value in [key, "restrita", "/pdf"])
    with app.banco() as db:
        db.execute("UPDATE chat_cotas SET usos=60")
        minute = db.execute("SELECT max(minuto) FROM chat_cotas").fetchone()[0]
    monkeypatch.setattr(time, "time", lambda: minute * 60)
    assert chat(key=key).status_code == 429
