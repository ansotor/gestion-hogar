-- ============================================================================
-- gestion-hogar · 01 · Esquema de datos
--
-- Esquemas:
--   api   -> lo que PostgREST publica como API REST (tablas y vistas del hogar)
--   auth  -> usuarios y secretos; nunca se publica
--
-- Este script solo se ejecuta cuando el volumen de PostgreSQL está vacío
-- (primer arranque). Los cambios posteriores irán en migraciones aparte.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- crypt(), gen_salt(), hmac()

CREATE SCHEMA api;
CREATE SCHEMA auth;

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------

-- Mantiene actualizado_en en cada UPDATE.
CREATE FUNCTION api.tocar_actualizado_en() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.actualizado_en := now();
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------
-- Catálogos (categorías normalizadas en lugar de texto libre)
-- ---------------------------------------------------------------------------

CREATE TABLE api.monedas (
  codigo   char(3) PRIMARY KEY CHECK (codigo ~ '^[A-Z]{3}$'),
  nombre   text NOT NULL,
  simbolo  text
);
COMMENT ON TABLE api.monedas IS 'Monedas ISO 4217 admitidas (EUR, GBP...).';

-- Una sola tabla de categorías para los tres módulos, separadas por "ambito".
-- Permite subcategorías (padre_id), p. ej. Hogar > Suministros > Luz.
CREATE TABLE api.categorias (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ambito    text NOT NULL CHECK (ambito IN ('documento', 'inventario', 'gasto')),
  nombre    text NOT NULL CHECK (btrim(nombre) <> ''),
  padre_id  uuid,
  color     text CHECK (color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$'),
  icono     text,
  activa    boolean NOT NULL DEFAULT true,
  creado_en timestamptz NOT NULL DEFAULT now(),
  -- Necesario para que las demás tablas referencien (id, ambito) y no se
  -- pueda asignar una categoría de gastos a un documento.
  UNIQUE (id, ambito),
  -- La subcategoría debe pertenecer al mismo ámbito que su padre.
  FOREIGN KEY (padre_id, ambito) REFERENCES api.categorias (id, ambito) ON DELETE RESTRICT
);
-- Nombre único por ámbito y nivel (sin distinguir mayúsculas).
CREATE UNIQUE INDEX categorias_nombre_unico
  ON api.categorias (ambito, COALESCE(padre_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(nombre));
COMMENT ON TABLE api.categorias IS 'Categorías de documentos, inventario y gastos.';

CREATE TABLE api.metodos_pago (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre    text NOT NULL CHECK (btrim(nombre) <> ''),
  tipo      text NOT NULL DEFAULT 'otro'
            CHECK (tipo IN ('efectivo', 'tarjeta', 'cuenta', 'transferencia', 'domiciliacion', 'otro')),
  moneda    char(3) REFERENCES api.monedas (codigo) ON DELETE RESTRICT,
  activo    boolean NOT NULL DEFAULT true,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX metodos_pago_nombre_unico ON api.metodos_pago (lower(nombre));
COMMENT ON TABLE api.metodos_pago IS 'Tarjetas, cuentas y formas de pago (Revolut EUR, efectivo...).';

-- ---------------------------------------------------------------------------
-- Archivos adjuntos
-- Compatible con las dos opciones aún por decidir:
--   a) archivo guardado en una carpeta local del PC (ruta_local) + copia en Drive
--   b) archivo guardado solo en Google Drive (drive_file_id)
-- ---------------------------------------------------------------------------

CREATE TABLE api.archivos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre_original text NOT NULL,
  tipo_mime       text,
  tamano_bytes    bigint CHECK (tamano_bytes IS NULL OR tamano_bytes >= 0),
  sha256          text CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),
  ruta_local      text,   -- ruta relativa dentro de la carpeta de archivos
  drive_file_id   text,   -- identificador del archivo en Google Drive
  creado_en       timestamptz NOT NULL DEFAULT now(),
  CHECK (ruta_local IS NOT NULL OR drive_file_id IS NOT NULL)
);
CREATE UNIQUE INDEX archivos_sha256_unico ON api.archivos (sha256) WHERE sha256 IS NOT NULL;
CREATE UNIQUE INDEX archivos_drive_unico  ON api.archivos (drive_file_id) WHERE drive_file_id IS NOT NULL;
COMMENT ON TABLE api.archivos IS 'PDFs, fotos y tickets. Local, Drive o ambos.';

-- ---------------------------------------------------------------------------
-- Ubicaciones (jerarquía recursiva: Vivienda > Estancia > Mueble > Balda/Cajón)
-- ---------------------------------------------------------------------------

CREATE TABLE api.ubicaciones (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre          text NOT NULL CHECK (btrim(nombre) <> ''),
  tipo            text NOT NULL DEFAULT 'otro'
                  CHECK (tipo IN ('vivienda', 'estancia', 'mueble', 'balda', 'cajon', 'caja', 'otro')),
  padre_id        uuid REFERENCES api.ubicaciones (id) ON DELETE RESTRICT,
  notas           text,
  foto_archivo_id uuid REFERENCES api.archivos (id) ON DELETE SET NULL,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  CHECK (padre_id IS NULL OR padre_id <> id)
);
CREATE INDEX ubicaciones_padre_idx ON api.ubicaciones (padre_id);
CREATE UNIQUE INDEX ubicaciones_nombre_unico
  ON api.ubicaciones (COALESCE(padre_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(nombre));

-- Impide ciclos (A dentro de B dentro de A).
CREATE FUNCTION api.ubicaciones_sin_ciclos() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.padre_id IS NOT NULL AND EXISTS (
    WITH RECURSIVE ancestros AS (
      SELECT id, padre_id FROM api.ubicaciones WHERE id = NEW.padre_id
      UNION
      SELECT u.id, u.padre_id FROM api.ubicaciones u JOIN ancestros a ON u.id = a.padre_id
    )
    SELECT 1 FROM ancestros WHERE id = NEW.id
  ) THEN
    RAISE EXCEPTION 'La ubicación no puede estar dentro de sí misma'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER ubicaciones_sin_ciclos
  BEFORE INSERT OR UPDATE OF padre_id ON api.ubicaciones
  FOR EACH ROW EXECUTE FUNCTION api.ubicaciones_sin_ciclos();
CREATE TRIGGER ubicaciones_actualizado_en
  BEFORE UPDATE ON api.ubicaciones
  FOR EACH ROW EXECUTE FUNCTION api.tocar_actualizado_en();

-- ---------------------------------------------------------------------------
-- Documentos (trámites, pólizas y renovaciones)
-- ---------------------------------------------------------------------------

CREATE TABLE api.documentos (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo            text NOT NULL CHECK (btrim(titulo) <> ''),
  categoria_id      uuid NOT NULL,
  categoria_ambito  text NOT NULL DEFAULT 'documento' CHECK (categoria_ambito = 'documento'),
  numero_referencia text,
  titular           text,
  fecha_emision     date,
  fecha_caducidad   date,
  dias_preaviso     integer NOT NULL DEFAULT 30 CHECK (dias_preaviso BETWEEN 0 AND 3650),
  archivo_id        uuid REFERENCES api.archivos (id) ON DELETE SET NULL,
  notas             text,
  creado_en         timestamptz NOT NULL DEFAULT now(),
  actualizado_en    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (categoria_id, categoria_ambito) REFERENCES api.categorias (id, ambito) ON DELETE RESTRICT,
  CHECK (fecha_caducidad IS NULL OR fecha_emision IS NULL OR fecha_caducidad >= fecha_emision)
);
CREATE INDEX documentos_caducidad_idx ON api.documentos (fecha_caducidad);
CREATE INDEX documentos_categoria_idx ON api.documentos (categoria_id);
CREATE TRIGGER documentos_actualizado_en
  BEFORE UPDATE ON api.documentos
  FOR EACH ROW EXECUTE FUNCTION api.tocar_actualizado_en();

-- Estado calculado de cada documento. Lo usarán la PWA (colores de alerta)
-- y el flujo diario de n8n (Fase 2): WHERE estado IN ('por_renovar','caducado').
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

-- ---------------------------------------------------------------------------
-- Inventario (objetos del hogar y garantías)
-- ---------------------------------------------------------------------------

CREATE TABLE api.inventario (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre           text NOT NULL CHECK (btrim(nombre) <> ''),
  categoria_id     uuid,
  categoria_ambito text NOT NULL DEFAULT 'inventario' CHECK (categoria_ambito = 'inventario'),
  ubicacion_id     uuid NOT NULL REFERENCES api.ubicaciones (id) ON DELETE RESTRICT,
  cantidad         integer NOT NULL DEFAULT 1 CHECK (cantidad >= 1),
  valor_estimado   numeric(12,2) CHECK (valor_estimado IS NULL OR valor_estimado >= 0),
  moneda           char(3) NOT NULL DEFAULT 'EUR' REFERENCES api.monedas (codigo) ON DELETE RESTRICT,
  marca            text,
  modelo           text,
  numero_serie     text,
  fecha_compra     date,
  garantia_hasta   date,
  documento_id     uuid REFERENCES api.documentos (id) ON DELETE SET NULL,  -- factura / garantía
  foto_archivo_id  uuid REFERENCES api.archivos (id) ON DELETE SET NULL,
  notas            text,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (categoria_id, categoria_ambito) REFERENCES api.categorias (id, ambito) ON DELETE RESTRICT,
  CHECK (garantia_hasta IS NULL OR fecha_compra IS NULL OR garantia_hasta >= fecha_compra)
);
CREATE INDEX inventario_ubicacion_idx ON api.inventario (ubicacion_id);
CREATE INDEX inventario_categoria_idx ON api.inventario (categoria_id);
CREATE INDEX inventario_garantia_idx  ON api.inventario (garantia_hasta);
CREATE INDEX inventario_busqueda_idx  ON api.inventario USING gin (to_tsvector('spanish', nombre || ' ' || COALESCE(notas, '')));
CREATE TRIGGER inventario_actualizado_en
  BEFORE UPDATE ON api.inventario
  FOR EACH ROW EXECUTE FUNCTION api.tocar_actualizado_en();

-- ---------------------------------------------------------------------------
-- Gastos recurrentes (suscripciones, recibos, seguros...)
-- Separados de los movimientos reales: aquí está la "regla"; cada cargo real
-- se registra en api.gastos y apunta a su recurrente.
-- ---------------------------------------------------------------------------

CREATE TABLE api.gastos_recurrentes (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concepto         text NOT NULL CHECK (btrim(concepto) <> ''),
  importe          numeric(12,2) NOT NULL CHECK (importe > 0),
  moneda           char(3) NOT NULL DEFAULT 'EUR' REFERENCES api.monedas (codigo) ON DELETE RESTRICT,
  categoria_id     uuid,
  categoria_ambito text NOT NULL DEFAULT 'gasto' CHECK (categoria_ambito = 'gasto'),
  metodo_pago_id   uuid REFERENCES api.metodos_pago (id) ON DELETE SET NULL,
  periodicidad     text NOT NULL DEFAULT 'mensual'
                   CHECK (periodicidad IN ('semanal', 'mensual', 'bimestral', 'trimestral', 'semestral', 'anual')),
  dia_cobro        smallint CHECK (dia_cobro IS NULL OR dia_cobro BETWEEN 1 AND 31),
  fecha_inicio     date NOT NULL DEFAULT CURRENT_DATE,
  fecha_fin        date,
  activo           boolean NOT NULL DEFAULT true,
  documento_id     uuid REFERENCES api.documentos (id) ON DELETE SET NULL,  -- contrato / póliza
  notas            text,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (categoria_id, categoria_ambito) REFERENCES api.categorias (id, ambito) ON DELETE RESTRICT,
  CHECK (fecha_fin IS NULL OR fecha_fin >= fecha_inicio)
);
CREATE TRIGGER gastos_recurrentes_actualizado_en
  BEFORE UPDATE ON api.gastos_recurrentes
  FOR EACH ROW EXECUTE FUNCTION api.tocar_actualizado_en();

-- ---------------------------------------------------------------------------
-- Gastos (movimientos reales, multimoneda)
-- ---------------------------------------------------------------------------

CREATE TABLE api.gastos (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha            date NOT NULL DEFAULT CURRENT_DATE,
  concepto         text NOT NULL CHECK (btrim(concepto) <> ''),
  -- Positivo = gasto. Negativo = devolución o ingreso.
  importe          numeric(12,2) NOT NULL CHECK (importe <> 0),
  moneda           char(3) NOT NULL DEFAULT 'EUR' REFERENCES api.monedas (codigo) ON DELETE RESTRICT,
  categoria_id     uuid,
  categoria_ambito text NOT NULL DEFAULT 'gasto' CHECK (categoria_ambito = 'gasto'),
  metodo_pago_id   uuid REFERENCES api.metodos_pago (id) ON DELETE SET NULL,
  recurrente_id    uuid REFERENCES api.gastos_recurrentes (id) ON DELETE SET NULL,
  documento_id     uuid REFERENCES api.documentos (id) ON DELETE SET NULL,  -- ticket / recibo
  -- Origen del movimiento y su identificador en ese origen. Evita duplicados
  -- al reimportar el mismo CSV: para Revolut, id_externo será una huella
  -- (hash) de fecha + descripción + importe + moneda + saldo.
  origen           text NOT NULL DEFAULT 'manual'
                   CHECK (origen IN ('manual', 'revolut_csv', 'otro_csv', 'n8n')),
  id_externo       text,
  notas            text,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (categoria_id, categoria_ambito) REFERENCES api.categorias (id, ambito) ON DELETE RESTRICT,
  CHECK (origen = 'manual' OR id_externo IS NOT NULL),
  -- Los NULL no chocan entre sí, así que los gastos manuales no se ven afectados.
  -- Permite importar con: POST /gastos?on_conflict=origen,id_externo
  --                      Prefer: resolution=ignore-duplicates
  CONSTRAINT gastos_sin_duplicados UNIQUE (origen, id_externo)
);
CREATE INDEX gastos_fecha_idx      ON api.gastos (fecha DESC);
CREATE INDEX gastos_categoria_idx  ON api.gastos (categoria_id);
CREATE INDEX gastos_recurrente_idx ON api.gastos (recurrente_id);
CREATE TRIGGER gastos_actualizado_en
  BEFORE UPDATE ON api.gastos
  FOR EACH ROW EXECUTE FUNCTION api.tocar_actualizado_en();

-- Resumen mensual por moneda y categoría (base de la analítica de la Fase 5).
CREATE VIEW api.gastos_resumen_mensual WITH (security_invoker = true) AS
SELECT
  date_trunc('month', g.fecha)::date AS mes,
  g.moneda,
  c.nombre                           AS categoria,
  sum(g.importe)                     AS total,
  count(*)                           AS movimientos
FROM api.gastos g
LEFT JOIN api.categorias c ON c.id = g.categoria_id
GROUP BY 1, 2, 3;

-- ---------------------------------------------------------------------------
-- Usuarios de la aplicación (privado)
-- ---------------------------------------------------------------------------

CREATE TABLE auth.usuarios (
  usuario    text PRIMARY KEY CHECK (usuario ~ '^[a-z0-9._-]{3,40}$'),
  clave_hash text NOT NULL,
  rol        text NOT NULL DEFAULT 'app_usuario',
  activo     boolean NOT NULL DEFAULT true,
  creado_en  timestamptz NOT NULL DEFAULT now()
);

-- Secretos internos (firma de JWT). Solo accesible para el propietario.
CREATE TABLE auth.secretos (
  clave text PRIMARY KEY,
  valor text NOT NULL
);
