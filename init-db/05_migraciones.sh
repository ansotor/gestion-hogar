#!/bin/sh
# ============================================================================
# gestion-hogar · 05 · Migraciones
# Aplica, en orden, los archivos de /migraciones (carpeta migraciones/ del
# repositorio) que aún no se hayan aplicado. Cada uno va en una transacción.
#
#  - En una instalación nueva se ejecuta solo, tras los scripts 01-04.
#  - En una instalación existente lo lanza scripts/migrar.ps1.
# ============================================================================
set -e

export PGOPTIONS="-c client_min_messages=warning"
PSQL="psql -v ON_ERROR_STOP=1 -X -q --username ${POSTGRES_USER:-postgres} --dbname ${POSTGRES_DB:-gestion_hogar}"

$PSQL -c "CREATE TABLE IF NOT EXISTS auth.migraciones (
            nombre      text PRIMARY KEY,
            aplicada_en timestamptz NOT NULL DEFAULT now());"

if [ ! -d /migraciones ]; then
  echo "gestion-hogar: no está montada la carpeta /migraciones (revisa docker-compose.yml)" >&2
  return 1 2>/dev/null || exit 1
fi

aplicadas=0
for archivo in $(ls /migraciones/*.sql 2>/dev/null | sort); do
  nombre=$(basename "$archivo")
  ya=$($PSQL -tA -c "SELECT 1 FROM auth.migraciones WHERE nombre = '$nombre'")
  if [ "$ya" != "1" ]; then
    echo "gestion-hogar: aplicando migración $nombre"
    $PSQL -1 -f "$archivo" -c "INSERT INTO auth.migraciones (nombre) VALUES ('$nombre')"
    aplicadas=$((aplicadas + 1))
  fi
done
echo "gestion-hogar: migraciones al día ($aplicadas aplicadas ahora)."
