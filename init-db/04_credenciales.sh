#!/bin/sh
# ============================================================================
# gestion-hogar · 04 · Contraseñas, secreto JWT y usuario inicial
# Lee los valores del .env (pasados al contenedor por docker-compose.yml).
# Se ejecuta una sola vez, al crear la base de datos.
# ============================================================================
set -e

for v in AUTHENTICATOR_PASSWORD N8N_DB_PASSWORD JWT_SECRET APP_USUARIO APP_CLAVE; do
  eval "valor=\${$v:-}"
  if [ -z "$valor" ]; then
    echo "ERROR: falta la variable $v en el .env" >&2
    exit 1
  fi
done

if [ "${#JWT_SECRET}" -lt 32 ]; then
  echo "ERROR: JWT_SECRET debe tener al menos 32 caracteres" >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 \
     --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
     -v pass_authenticator="$AUTHENTICATOR_PASSWORD" \
     -v pass_n8n="$N8N_DB_PASSWORD" \
     -v jwt_secret="$JWT_SECRET" \
     -v jwt_dias="${JWT_DIAS_VALIDEZ:-30}" \
     -v app_usuario="$APP_USUARIO" \
     -v app_clave="$APP_CLAVE" <<'SQL'
ALTER ROLE authenticator  PASSWORD :'pass_authenticator';
ALTER ROLE automatizacion PASSWORD :'pass_n8n';

INSERT INTO auth.secretos (clave, valor) VALUES
  ('jwt_secret',       :'jwt_secret'),
  ('jwt_dias_validez', :'jwt_dias');

INSERT INTO auth.usuarios (usuario, clave_hash)
VALUES (lower(:'app_usuario'), crypt(:'app_clave', gen_salt('bf', 12)));
SQL

echo "gestion-hogar: credenciales y usuario '$APP_USUARIO' creados."
