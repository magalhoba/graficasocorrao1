"""Tests with synthetic orders in memory; never needs a production database."""
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
from urllib.parse import urlencode

from app import criar_tabelas_equipe, fila_paginada, segredo_links


def test_paginated_queue():
    with sqlite3.connect(":memory:") as db:
        criar_tabelas_equipe(db)
        # Existing app signs PDF URLs even on a page without an attachment.
        db.execute("INSERT OR IGNORE INTO configuracao(chave, valor) VALUES ('segredo_links', 'synthetic')")
        assert segredo_links(db)
        db.execute("CREATE TABLE pedidos (serial INTEGER PRIMARY KEY, protocolo TEXT UNIQUE, pedido TEXT)")
        march = int(datetime(2026, 4, 1, 1, tzinfo=timezone.utc).timestamp() * 1000)
        for serial in range(1, 31):
            _add(db, serial, "Recebido")
        _add(db, 31, "Recebido", received=True)
        _add(db, 32, "Em produção", received=True)
        _add(db, 33, "Entregue", received=True, time=march)
        _add(db, 34, "Entregue", received=True, time=march + 86400000)

        def get(**kwargs):
            return fila_paginada({"QUERY_STRING": urlencode(kwargs)}, db)

        first = get(step="unreceived", q="clinica")
        assert first["total"] == 30 and _serials(first) == list(range(1, 26))
        assert first["counts"]["waiting"] == 1
        assert first["counts"]["Em produção"] == 1
        second = get(step="unreceived", after=first["next"])
        assert _serials(second) == list(range(26, 31)) and not second["next"]
        assert _serials(get(step="unreceived", before=second["previous"])) == _serials(first)
        assert _serials(get(step="", focus="GRA-0032")) == [32, 31]
        assert _serials(get(step="Entregue", start="2026-03-01", end="2026-03-31")) == [33]
        assert get(step="")["months"] == ["2026-04", "2026-03"]
        assert get(step="")["hiddenDelivered"] == 2
        assert [item["serial"] for item in get(since=28)["arrivals"]] == [29, 30]
        assert get(since=28)["maxSerial"] == 34


def _add(db, serial, state, received=False, time=1):
    protocol = f"GRA-{serial:04d}"
    item = {"id": protocol, "state": state, "sector": "Clínica", "material": "Ficha",
            "urgent": False, "history": [{"state": state, "time": time}]}
    if received:
        item["receivedBy"] = "Atendente"
    db.execute("INSERT INTO pedidos VALUES (?, ?, ?)", (serial, protocol, json.dumps(item)))


def _serials(page):
    return [order["serial"] for order in page["orders"]]


def test_selector_migration():
    with sqlite3.connect(":memory:") as db:
        db.execute("CREATE TABLE pedidos (serial INTEGER PRIMARY KEY, protocolo TEXT UNIQUE, pedido TEXT)")
        _add(db, 1, "Recebido")
        original = db.execute("SELECT pedido FROM pedidos").fetchone()[0]
        db.commit()
        db.executescript((Path(__file__).parent / "migrations/queue_selectors_sqlite.sql").read_text())
        assert db.execute("SELECT fila_setor,fila_etapa,fila_criado,fila_entregue,fila_urgente,pedido FROM pedidos").fetchone() == (
            "Clínica", "Recebido", 1, None, 0, original)
        dados = json.loads(original)
        dados.update(state="Entregue", urgent=True)
        dados["history"].append({"state": "Entregue", "time": 2})
        db.execute("UPDATE pedidos SET pedido = ? WHERE serial = 1", (json.dumps(dados),))
        assert db.execute("SELECT fila_etapa,fila_entregue,fila_urgente FROM pedidos").fetchone() == ("Entregue", 2, 1)
        db.execute("INSERT INTO pedidos(serial,protocolo,pedido) VALUES (2, 'SINTETICO-2', ?)", (original,))
        assert db.execute("SELECT fila_setor,fila_criado FROM pedidos WHERE serial = 2").fetchone() == ("Clínica", 1)


if __name__ == "__main__":
    test_paginated_queue()
    test_selector_migration()
