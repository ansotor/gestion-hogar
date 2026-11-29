-- ============================================================================
-- gestion-hogar · migración 002 · Archivos adjuntos y copias de seguridad
--
--   - api.archivos: ahora sabe de qué cliente y de qué usuario es cada archivo
--     (preparado para marca blanca / varios clientes en la misma instalación).
--   - api.documento_archivos: varios PDFs y fotos por documento.
--   - Al quitar el último enlace a un archivo, se borra su fila y su ruta pasa
--     a auth.archivos_por_borrar; el servicio de archivos borra el fichero.
--   - Rol servicio_archivos: el ÚNICO que puede dar de alta archivos (lo usa
--     el contenedor gh_archivos). La app solo puede leerlos.
--   - api.copias_seguridad: registro de cada copia semanal y de su prueba
--     de restauración (lo escribe el contenedor gh_copias).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Propietario de cada archivo
-- ---------------------------------------------------------------------------

ALTER TABLE api.archivos
  ADD COLUMN cliente     text NOT NULL DEFAULT 'principal'
                         CHECK (cliente ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  ADD COLUMN propietario text
                         CHECK (propietario IS NULL OR propietario ~ '^[a-z0-9._-]{3,40}$');
COMMENT ON COLUMN api.archivos.cliente IS
  'Identificador del cliente (marca blanca). Una sola instalación casera usa "principal".';
COMMENT ON COLUMN api.archivos.propietario IS 'Usuario que subió el archivo.';
COMMENT ON COLUMN api.archivos.ruta_local IS
  'Ruta relativa dentro de la carpeta de archivos: <cliente>/<usuario>/<año>/<mes>/<id>.<ext>';

-- El mismo archivo (misma huella) solo se guarda una vez POR PROPIETARIO, no
-- en toda la instalación: dos clientes distintos nunca comparten fichero.
DROP INDEX api.archivos_sha256_unico;
CREATE UNIQUE INDEX archivos_sha256_unico
  ON api.archivos (cliente, COALESCE(propietario, ''), sha256) WHERE sha256 IS NOT NULL;
CREATE UNIQUE INDEX archivos_ruta_unica ON api.archivos (ruta_local) WHERE ruta_local IS NOT NULL;
CREATE INDEX archivos_propietario_idx ON api.archivos (cliente, propietario);

-- ---------------------------------------------------------------------------
-- Varios adjuntos por documento
-- ---------------------------------------------------------------------------

CREATE TABLE api.documento_archivos (
  documento_id uuid NOT NULL REFERENCES api.documentos (id) ON DELETE CASCADE,
  archivo_id   uuid NOT NULL REFERENCES api.archivos (id) ON DELETE CASCADE,
  creado_en    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (documento_id, archivo_id)
);
CREATE INDEX documento_archivos_archivo_idx ON api.documento_archivos (archivo_id);
COMMENT ON TABLE api.documento_archivos IS 'Fotos y PDFs adjuntos a cada documento.';

-- documentos.archivo_id (un solo archivo) queda obsoleto. Se conserva lo que hubiera.
INSERT INTO api.documento_archivos (documento_id, archivo_id)
SELECT id, archivo_id FROM api.documentos WHERE archivo_id IS NOT NULL
ON CONFLICT DO NOTHING;
COMMENT ON COLUMN api.documentos.archivo_id IS 'Obsoleto desde la migración 002: usar api.documento_archivos.';

CREATE VIEW api.documento_adjuntos WITH (security_invoker = true) AS
SELECT da.documento_id, a.id, a.nombre_original, a.tipo_mime, a.tamano_bytes, da.creado_en
FROM api.documento_archivos da
JOIN api.archivos a ON a.id = da.archivo_id;

-- La vista de estado añade el número de adjuntos (icono de clip en la lista).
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
  END AS estado,
  (SELECT count(*) FROM api.documento_archivos da WHERE da.documento_id = d.id)::integer AS adjuntos
FROM api.documentos d
JOIN api.categorias c ON c.id = d.categoria_id;

-- ---------------------------------------------------------------------------
-- Limpieza: archivos que ya no usa nadie
-- ---------------------------------------------------------------------------

CREATE TABLE auth.archivos_por_borrar (
  ruta_local text PRIMARY KEY,
  desde      timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION auth.archivo_en_uso(archivo uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM api.documento_archivos WHERE archivo_id = archivo)
      OR EXISTS (SELECT 1 FROM api.documentos   WHERE archivo_id = archivo)
      OR EXISTS (SELECT 1 FROM api.inventario   WHERE foto_archivo_id = archivo)
      OR EXISTS (SELECT 1 FROM api.ubicaciones  WHERE foto_archivo_id = archivo);
$$;

CREATE FUNCTION auth.limpiar_archivo_huerfano() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = api, auth, pg_temp AS $$
BEGIN
  IF NOT auth.archivo_en_uso(OLD.archivo_id) THEN
    DELETE FROM api.archivos WHERE id = OLD.archivo_id;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER documento_archivos_limpieza
  AFTER DELETE ON api.documento_archivos
  FOR EACH ROW EXECUTE FUNCTION auth.limpiar_archivo_huerfano();

CREATE FUNCTION auth.encolar_borrado_archivo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = api, auth, pg_temp AS $$
BEGIN
  IF OLD.ruta_local IS NOT NULL THEN
    INSERT INTO auth.archivos_por_borrar (ruta_local) VALUES (OLD.ruta_local)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER archivos_encolar_borrado
  AFTER DELETE ON api.archivos
  FOR EACH ROW EXECUTE FUNCTION auth.encolar_borrado_archivo();

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA auth FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- Rol del servicio de archivos
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'servicio_archivos') THEN
    CREATE ROLE servicio_archivos NOLOGIN;
  END IF;
END $$;
GRANT servicio_archivos TO authenticator;
GRANT USAGE ON SCHEMA api TO servicio_archivos;
GRANT SELECT ON api.documentos TO servicio_archivos;
GRANT SELECT, INSERT ON api.archivos TO servicio_archivos;
GRANT SELECT, INSERT, DELETE ON api.documento_archivos TO servicio_archivos;

-- La app (y n8n) solo leen: todo alta o baja de archivos pasa por el servicio,
-- que es quien escribe y borra los ficheros del disco.
REVOKE INSERT, UPDATE, DELETE ON api.archivos, api.documento_archivos FROM app_usuario;

-- Alta de un archivo ya guardado en disco por el servicio. Si el propietario ya
-- tenía ese mismo archivo (misma huella), se reutiliza y el servicio borra la
-- copia recién escrita.
CREATE FUNCTION api.registrar_archivo(
  id uuid, documento_id uuid, cliente text, propietario text,
  nombre_original text, tipo_mime text, tamano_bytes bigint, sha256 text, ruta_local text
) RETURNS json
LANGUAGE plpgsql AS $$
DECLARE
  existente uuid;
  final     uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM api.documentos d WHERE d.id = registrar_archivo.documento_id) THEN
    RAISE EXCEPTION 'El documento no existe' USING ERRCODE = 'P0002';
  END IF;

  SELECT a.id INTO existente FROM api.archivos a
   WHERE a.cliente = registrar_archivo.cliente
     AND COALESCE(a.propietario, '') = COALESCE(registrar_archivo.propietario, '')
     AND a.sha256 = registrar_archivo.sha256;

  IF existente IS NULL THEN
    INSERT INTO api.archivos (id, cliente, propietario, nombre_original, tipo_mime,
                              tamano_bytes, sha256, ruta_local)
    VALUES (registrar_archivo.id, registrar_archivo.cliente, registrar_archivo.propietario,
            registrar_archivo.nombre_original, registrar_archivo.tipo_mime,
            registrar_archivo.tamano_bytes, registrar_archivo.sha256, registrar_archivo.ruta_local);
    final := registrar_archivo.id;
  ELSE
    final := existente;
  END IF;

  INSERT INTO api.documento_archivos (documento_id, archivo_id)
  VALUES (registrar_archivo.documento_id, final)
  ON CONFLICT DO NOTHING;

  RETURN json_build_object('id', final, 'reutilizado', existente IS NOT NULL);
END $$;

-- Rutas de ficheros que ya se pueden borrar del disco (y las saca de la cola).
CREATE FUNCTION api.archivos_pendientes_borrar() RETURNS SETOF text
LANGUAGE sql SECURITY DEFINER
SET search_path = auth, pg_temp AS $$
  DELETE FROM auth.archivos_por_borrar RETURNING ruta_local;
$$;

REVOKE EXECUTE ON FUNCTION api.registrar_archivo(uuid, uuid, text, text, text, text, bigint, text, text),
                           api.archivos_pendientes_borrar()
  FROM PUBLIC, app_usuario;
GRANT EXECUTE ON FUNCTION api.registrar_archivo(uuid, uuid, text, text, text, text, bigint, text, text),
                          api.archivos_pendientes_borrar()
  TO servicio_archivos;

-- ---------------------------------------------------------------------------
-- Registro de copias de seguridad
-- ---------------------------------------------------------------------------

CREATE TABLE api.copias_seguridad (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  iniciada_en          timestamptz NOT NULL,
  terminada_en         timestamptz NOT NULL DEFAULT now(),
  correcta             boolean NOT NULL,
  restauracion_probada boolean NOT NULL DEFAULT false,
  nombre_archivo       text,
  tamano_bytes         bigint,
  num_archivos         integer,
  resumen              jsonb,
  mensaje              text
);
CREATE INDEX copias_seguridad_fecha_idx ON api.copias_seguridad (iniciada_en DESC);
COMMENT ON TABLE api.copias_seguridad IS 'Historial de copias semanales y de sus pruebas de restauración.';
REVOKE INSERT, UPDATE, DELETE ON api.copias_seguridad FROM app_usuario;

NOTIFY pgrst, 'reload schema';
