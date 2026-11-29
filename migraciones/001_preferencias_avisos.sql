-- ============================================================================
-- gestion-hogar · migración 001 · Preferencias de avisos
--   - api.ajustes_avisos: una sola fila con los canales activos.
--   - api.documentos.avisar: permite silenciar un documento concreto.
-- ============================================================================

CREATE TABLE api.ajustes_avisos (
  id             boolean PRIMARY KEY DEFAULT true CHECK (id),  -- siempre una sola fila
  correo         boolean NOT NULL DEFAULT true,
  whatsapp       boolean NOT NULL DEFAULT false,               -- reservado (aún sin envío)
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE api.ajustes_avisos IS 'Canales por los que se envía el aviso diario de caducidades.';
INSERT INTO api.ajustes_avisos (id) VALUES (true);
CREATE TRIGGER ajustes_avisos_actualizado_en
  BEFORE UPDATE ON api.ajustes_avisos
  FOR EACH ROW EXECUTE FUNCTION api.tocar_actualizado_en();
-- La fila única no se puede borrar ni duplicar desde la API.
REVOKE INSERT, DELETE ON api.ajustes_avisos FROM app_usuario;

ALTER TABLE api.documentos ADD COLUMN avisar boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN api.documentos.avisar IS 'false = no incluir este documento en los avisos.';

-- La vista usa d.*, así que hay que recrearla para que incluya la columna nueva.
DROP VIEW api.documentos_estado;
CREATE VIEW api.documentos_estado WITH (security_invoker = true) AS
SELECT
  d.*,
  c.nombre AS categoria,
  (d.fecha_caducidad - CURRENT_DATE) AS dias_restantes,
  CASE
    WHEN d.fecha_caducidad IS NULL                                   THEN 'sin_caducidad'
    WHEN d.fecha_caducidad < CURRENT_DATE                            THEN 'caducado'
    WHEN d.fecha_caducidad - d.dias_preaviso <= CURRENT_DATE         THEN 'por_renovar'
    ELSE 'vigente'
  END AS estado
FROM api.documentos d
JOIN api.categorias c ON c.id = d.categoria_id;

-- PostgREST recarga el esquema para ver los cambios sin reiniciar.
NOTIFY pgrst, 'reload schema';
