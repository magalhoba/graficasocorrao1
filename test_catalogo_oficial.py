"""Valida a troca de catálogo em bancos locais e sem tocar em produção."""
from contextlib import closing
import json
import os
import sqlite3
from unittest.mock import patch

import app


def captura(db):
    return db.execute("SELECT chave, nome, autor FROM materiais ORDER BY chave").fetchall()


def marcacao(db):
    return db.execute("SELECT valor FROM configuracao WHERE chave = ?",
                      (app.CATALOGO_OFICIAL_BACKUP,)).fetchone()


with closing(sqlite3.connect(":memory:")) as db:
    with db:
        db.execute("CREATE TABLE pedidos (serial INTEGER PRIMARY KEY, protocolo TEXT, pedido TEXT)")
        db.execute("INSERT INTO pedidos VALUES (1, 'PEDIDO-DE-TESTE', '{}')")
        app.criar_tabelas_equipe(db)
        db.execute("INSERT INTO arquivos VALUES ('PEDIDO-DE-TESTE', 'manual.pdf', 1, X'01', 123)")
        db.execute("INSERT INTO usuarios (login, nome, senha, papel, ativo) VALUES ('admin', 'Teste', 'hash-ficticio', 'admin', 1)")
    antes = captura(db)
    assert len(antes) == 362
    for ambiente in ("preview", "development", ""):
        with patch.dict(os.environ, {"VERCEL": "1", "VERCEL_ENV": ambiente}):
            assert not app.migrar_catalogo_oficial(db)
    assert captura(db) == antes and marcacao(db) is None

    # Alteração concorrente anterior à troca: o catálogo diverge e não é limpo.
    with db:
        db.execute("INSERT INTO materiais VALUES ('extra', 'Extra', 'admin')")
        assert not app.trocar_catalogo_conferido(db)
        assert len(captura(db)) == 363 and marcacao(db) is None
        db.execute("DELETE FROM materiais WHERE chave = 'extra'")

    # Se a carga falhar, a mesma transação recupera a lista anterior inteira.
    db.execute("""CREATE TEMP TRIGGER falha_catalogo BEFORE INSERT ON materiais
        BEGIN SELECT RAISE(ABORT, 'falha injetada'); END""")
    try:
        with db:
            app.trocar_catalogo_conferido(db)
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("A falha de importação não foi simulada")
    assert captura(db) == antes and marcacao(db) is None
    db.execute("DROP TRIGGER falha_catalogo")

    with db:
        assert app.trocar_catalogo_conferido(db)
    depois = captura(db)
    assert len(depois) == 131
    assert sorted(nome for _, nome, _ in depois) == sorted(app.IMPRESSOS_OFICIAIS)
    assert json.loads(marcacao(db)[0]) == [list(linha) for linha in antes]
    assert len([nome for _, nome, _ in depois if app.material_mapa(nome)]) == 7
    assert len([nome for _, nome, _ in depois if "(IMP.05-036)" in nome]) == 2
    assert db.execute("SELECT protocolo FROM pedidos").fetchall() == [("PEDIDO-DE-TESTE",)]
    assert db.execute("SELECT protocolo FROM arquivos").fetchall() == [("PEDIDO-DE-TESTE",)]
    assert db.execute("SELECT login FROM usuarios").fetchall() == [("admin",)]
    with db:
        db.execute("INSERT INTO materiais VALUES ('posterior', 'Posterior', 'admin')")
        assert not app.trocar_catalogo_conferido(db)
        assert len(captura(db)) == 132
        assert json.loads(marcacao(db)[0]) == [list(linha) for linha in antes]

print("Catálogo: prévia segura, troca de 362 por 131, cópia, repetição e reversão validadas.")
