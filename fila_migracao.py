"""Migração transacional do índice auxiliar da fila em PostgreSQL."""

CHAVE = "fila_projecao_v1"

# O SQL também está em migrations/ para manutenção manual.
# Aqui fica empacotado junto com a aplicação, inclusive na Vercel.
DDL = r"""
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS fila_setor TEXT,
                    ADD COLUMN IF NOT EXISTS fila_etapa TEXT,
                    ADD COLUMN IF NOT EXISTS fila_criado BIGINT,
                    ADD COLUMN IF NOT EXISTS fila_entregue BIGINT,
                    ADD COLUMN IF NOT EXISTS fila_urgente INTEGER;
CREATE OR REPLACE FUNCTION pedidos_atualizar_projecao_fila() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  payload JSONB := NEW.pedido::jsonb;
  valor TEXT;
BEGIN
  NEW.fila_setor := payload->>'sector';
  NEW.fila_etapa := payload->>'state';
  valor := payload#>>'{history,0,time}';
  NEW.fila_criado := CASE WHEN valor ~ '^[0-9]{1,16}$' THEN valor::bigint ELSE NULL END;
  SELECT evento->>'time' INTO valor
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(payload->'history') = 'array'
                                   THEN payload->'history' ELSE '[]'::jsonb END)
         WITH ORDINALITY AS eventos(evento, posicao)
   WHERE evento->>'state'='Entregue' ORDER BY posicao DESC LIMIT 1;
  NEW.fila_entregue := CASE WHEN valor ~ '^[0-9]{1,16}$' THEN valor::bigint ELSE NULL END;
  NEW.fila_urgente := CASE WHEN payload->>'urgent' IN ('true','1') THEN 1 ELSE 0 END;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS pedidos_fila_projecao ON pedidos;
CREATE TRIGGER pedidos_fila_projecao BEFORE INSERT OR UPDATE OF pedido ON pedidos
  FOR EACH ROW EXECUTE FUNCTION pedidos_atualizar_projecao_fila();
UPDATE pedidos SET pedido = pedido WHERE fila_etapa IS NULL;
CREATE INDEX IF NOT EXISTS pedidos_fila_etapa_entrega ON pedidos(fila_etapa,fila_entregue,serial);
CREATE INDEX IF NOT EXISTS pedidos_fila_setor_criado ON pedidos(fila_setor,fila_criado);
CREATE INDEX IF NOT EXISTS pedidos_fila_urgente_criado ON pedidos(fila_criado) WHERE fila_urgente=1;
"""


def aplicar(db):
    """Executar dentro da transação e do bloqueio de inicialização do app."""
    if db.execute("SELECT 1 FROM configuracao WHERE chave = %s", (CHAVE,)).fetchone():
        return
    # Evita bloquear as solicitações por muito tempo se o banco estiver ocupado.
    db.execute("SET LOCAL lock_timeout = '4s'")
    db.execute("SET LOCAL statement_timeout = '20s'")
    db.execute("LOCK TABLE pedidos IN SHARE ROW EXCLUSIVE MODE")
    assinatura = "COUNT(*), COALESCE(SUM(hashtextextended(protocolo || ':' || pedido, serial)), 0)"
    antes = db.execute("SELECT " + assinatura + " FROM pedidos").fetchone()
    db.execute(DDL)
    depois = db.execute("SELECT " + assinatura + " FROM pedidos").fetchone()
    faltando = db.execute(
        "SELECT COUNT(*) FROM pedidos WHERE fila_etapa IS NULL AND pedido::jsonb ? 'state'"
    ).fetchone()[0]
    if antes != depois or faltando:
        raise RuntimeError("A verificação de preservação dos pedidos não passou")
    db.execute("INSERT INTO configuracao(chave, valor) VALUES (%s, '1')", (CHAVE,))
