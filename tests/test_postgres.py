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
            # Exercita a mesma inicialização publicada com VERCEL_ENV=production.
            # Um registro anterior ao deploy entrega às 23h50 locais de 02/01.
            import json
            from datetime import datetime, timezone
            with psycopg.connect(isolado) as db:
                pr, corpo = db.execute("SELECT protocolo, pedido FROM pedidos ORDER BY serial DESC LIMIT 1").fetchone()
                corpo = json.loads(corpo)
                corpo["state"] = "Entregue"
                corpo["history"].append({"state": "Entregue", "time": int(
                    datetime(2028, 1, 3, 2, 50, tzinfo=timezone.utc).timestamp() * 1000)})
                db.execute("UPDATE pedidos SET pedido=%s WHERE protocolo=%s", (json.dumps(corpo), pr))
                antes = db.execute("SELECT protocolo, pedido FROM pedidos ORDER BY serial").fetchall()
            casos = [
                "?step=Entregue&start=2028-01-02&end=2028-01-02",
                "?step=Entregue&start=2028-01-03&end=2028-01-03",
                "?step=waiting&start=2028-01-02&end=2028-01-02",
                "?step=&start=2028-01-02&end=2028-01-02",
                "?step=&q=formulario&start=2028-01-02&end=2028-01-02",
            ]
            with app.test_client() as cliente:
                fallback = [cliente.get("/api/queue" + caso, headers=headers).get_json() for caso in casos]
            assert fallback[0]["orders"][0]["id"] == pr
            assert fallback[1]["orders"] == []
            monkeypatch.setenv("VERCEL", "1")
            monkeypatch.setenv("VERCEL_ENV", "production")
            monkeypatch.setattr(grafica, "_schema_ready", False)
            with app.test_client() as cliente:
                assert cliente.get("/api/health").status_code == 200
                assert cliente.get("/api/health?schema=fila").get_json() == {"status": "ok", "filaIndexada": True}
                indexado = [cliente.get("/api/queue" + caso, headers=headers).get_json() for caso in casos]
            assert indexado == fallback
            with psycopg.connect(isolado) as db:
                assert db.execute("SELECT protocolo, pedido FROM pedidos ORDER BY serial").fetchall() == antes
                assert db.execute("SELECT valor FROM configuracao WHERE chave='fila_projecao_v1'").fetchone() == ("1",)
            monkeypatch.setattr(grafica, "_schema_ready", False)
            grafica.inicializar()
        finally:
            admin.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))
