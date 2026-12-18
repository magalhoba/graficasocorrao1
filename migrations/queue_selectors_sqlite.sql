-- Optional migration. Run once on a copied SQLite database, not a live one.
-- The JSON payload stays canonical. No protocol, attachment or history is changed.
BEGIN IMMEDIATE;
ALTER TABLE pedidos ADD COLUMN fila_setor TEXT;
ALTER TABLE pedidos ADD COLUMN fila_etapa TEXT;
ALTER TABLE pedidos ADD COLUMN fila_criado BIGINT;
ALTER TABLE pedidos ADD COLUMN fila_entregue BIGINT;
ALTER TABLE pedidos ADD COLUMN fila_urgente INTEGER;
CREATE VIEW pedidos_fila_projecao AS
SELECT serial, json_extract(pedido,'$.sector') setor,
       json_extract(pedido,'$.state') etapa,
       json_extract(pedido,'$.history[0].time') criado,
       (SELECT json_extract(evento.value,'$.time')
          FROM json_each(pedidos.pedido,'$.history') evento
         WHERE json_extract(evento.value,'$.state') = 'Entregue'
         ORDER BY CAST(evento.key AS INTEGER) DESC LIMIT 1) entregue,
       COALESCE(json_extract(pedido,'$.urgent'),0) urgente
  FROM pedidos;
UPDATE pedidos
   SET (fila_setor,fila_etapa,fila_criado,fila_entregue,fila_urgente) =
       (SELECT setor,etapa,criado,entregue,urgente FROM pedidos_fila_projecao AS p WHERE p.serial=pedidos.serial);
CREATE TRIGGER pedidos_fila_insert AFTER INSERT ON pedidos BEGIN
  UPDATE pedidos SET (fila_setor,fila_etapa,fila_criado,fila_entregue,fila_urgente) =
    (SELECT setor,etapa,criado,entregue,urgente FROM pedidos_fila_projecao WHERE serial=NEW.serial)
    WHERE serial=NEW.serial;
END;
CREATE TRIGGER pedidos_fila_update AFTER UPDATE OF pedido ON pedidos BEGIN
  UPDATE pedidos SET (fila_setor,fila_etapa,fila_criado,fila_entregue,fila_urgente) =
    (SELECT setor,etapa,criado,entregue,urgente FROM pedidos_fila_projecao WHERE serial=NEW.serial)
    WHERE serial=NEW.serial;
END;
CREATE INDEX pedidos_fila_etapa_entrega ON pedidos(fila_etapa,fila_entregue,serial);
CREATE INDEX pedidos_fila_setor_criado ON pedidos(fila_setor,fila_criado);
CREATE INDEX pedidos_fila_urgente_criado ON pedidos(fila_criado) WHERE fila_urgente = 1;
COMMIT;
