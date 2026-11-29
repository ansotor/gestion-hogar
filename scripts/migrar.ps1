# ============================================================================
# gestion-hogar · aplica las migraciones pendientes de la base de datos
#
# Uso (desde la carpeta del proyecto, en PowerShell), después de "git pull":
#   powershell -ExecutionPolicy Bypass -File .\scripts\migrar.ps1
#
# Es seguro ejecutarlo varias veces: solo aplica lo que falte. Hace antes una
# copia de seguridad en backups\ por si hubiera que volver atrás.
# ============================================================================
$ErrorActionPreference = "Stop"

New-Item -ItemType Directory -Force -Path backups | Out-Null
$copia = "backups\antes-de-migrar-$(Get-Date -Format 'yyyyMMdd-HHmmss').dump"
Write-Host "1. Copia de seguridad -> $copia"
docker exec gh_postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/antes.dump'
if ($LASTEXITCODE -ne 0) { throw "No se pudo hacer la copia de seguridad" }
docker cp gh_postgres:/tmp/antes.dump $copia
docker exec gh_postgres rm -f /tmp/antes.dump

Write-Host "2. Actualizando el contenedor de la base de datos (monta la carpeta migraciones)"
docker compose up -d --wait db
if ($LASTEXITCODE -ne 0) { throw "La base de datos no arrancó" }

Write-Host "3. Aplicando migraciones"
docker exec gh_postgres sh /docker-entrypoint-initdb.d/05_migraciones.sh
if ($LASTEXITCODE -ne 0) { throw "Falló una migración. Los datos no se han tocado (cada migración va en una transacción)." }

Write-Host "4. Reiniciando la API para que vea los cambios"
docker compose restart api | Out-Null

Write-Host "Listo." -ForegroundColor Green
