"""Teste opcional com PostgreSQL descartável, exclusivamente local."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import uuid

import pytest


def test_postgres_migracao_cotas_e_fila(monkeypatch):
    porta = os.environ.get("GRAFICA_TEST_PG_PORT")
    if not porta:
        pytest.skip("PostgreSQL descartável não configurado")
    assert porta.isdecimal() and 1 <= int(porta) <= 65535
    import psycopg
    from psycopg import sql
    dsn = f"postgresql://postgres:teste@127.0.0.1:{porta}/grafica_test"
    schema = "teste_grafica_" + uuid.uuid4().hex
    with psycopg.connect(dsn, autocommit=True) as admin:
        admin.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        try:
            isolado = dsn + "?options=-csearch_path%3D" + schema
            monkeypatch.setenv("DATABASE_URL", isolado)
            monkeypatch.delenv("VERCEL", raising=False)
            monkeypatch.delenv("VERCEL_ENV", raising=False)
            monkeypatch.setenv("GRAFICA_SENHA_EQUIPE", "somente-teste-local")
            monkeypatch.setenv("GRAFICA_LIMITE_PEDIDOS_IP", "7")
            import app as grafica
            from main import app
            monkeypatch.setattr(grafica, "_schema_ready", False)
            grafica.inicializar()
            pedido = dict(sector="CME", requester="Pessoa de teste", material="FORMULÁRIO FICTÍCIO",
                          quantity=3, needed="2028-01-01", urgent=False)
            with app.test_client() as cliente:
                criado = cliente.post("/api/orders", json=pedido)
                assert criado.status_code == 201, criado.get_json()
                protocolo = criado.get_json()["id"]
            migracao = Path(__file__).resolve().parents[1] / "migrations/queue_selectors_postgres.sql"
            with psycopg.connect(isolado, autocommit=True) as db:
                original = db.execute("SELECT protocolo, pedido FROM pedidos").fetchone()
                db.execute(migracao.read_text())
                db.execute(migracao.read_text())  # repetível
                assert db.execute("SELECT protocolo, pedido FROM pedidos").fetchone() == original
                assert db.execute(
                    "SELECT fila_setor, fila_etapa, fila_urgente FROM pedidos"
                ).fetchone() == ("CME", "Recebido", 0)
            def registrar(_):
                with app.test_client() as cliente:
                    return cliente.post("/api/orders", json=pedido).status_code
            with ThreadPoolExecutor(max_workers=8) as pool:
                statuses = list(pool.map(registrar, range(10)))
            assert statuses.count(201) == 6 and statuses.count(429) == 4, statuses
            with app.test_client() as cliente:
                auth = cliente.post("/api/login", json={"login": "administrador", "password": "somente-teste-local"})
                token = auth.get_json()["token"]
                headers = {"Authorization": "Bearer " + token}
                fila = cliente.get("/api/queue?step=unreceived", headers=headers).get_json()
                assert len(fila["orders"]) == 7 and fila["orders"][0]["id"] == protocolo
                versao = fila["orders"][0]["version"]
                assert cliente.post(f"/api/orders/{protocolo}/status", headers=headers,
                    json={"state": "Recebido", "version": versao, "confirm": True}).status_code == 200
                espera = cliente.get("/api/queue?step=waiting", headers=headers).get_json()
                assert [ordem["id"] for ordem in espera["orders"]] == [protocolo]
            with psycopg.connect(isolado) as db:
                assert db.execute("SELECT COUNT(*) FROM pedidos WHERE fila_setor='CME'").fetchone()[0] == 7
        finally:
            admin.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))
