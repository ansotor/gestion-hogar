# ============================================================================
# gestion-hogar · copias de seguridad: hacer, comprobar y restaurar
#
# Uso (desde la carpeta del proyecto, en PowerShell):
#
#   Ver las copias que hay:
#     powershell -ExecutionPolicy Bypass -File .\scripts\restaurar.ps1
#
#   Hacer una copia ahora (además de la automática de los domingos):
#     powershell -ExecutionPolicy Bypass -File .\scripts\restaurar.ps1 -CopiaAhora
#
#   Comprobar una copia SIN tocar nada (la restaura en una base temporal):
#     powershell -ExecutionPolicy Bypass -File .\scripts\restaurar.ps1 -Probar
#     powershell -ExecutionPolicy Bypass -File .\scripts\restaurar.ps1 -Probar -Copia gestion-hogar-20261206-030000.tar.gz
#
#   RESTAURAR (sustituye los datos y archivos actuales por los de la copia):
#     powershell -ExecutionPolicy Bypass -File .\scripts\restaurar.ps1 -Restaurar
#     powershell -ExecutionPolicy Bypass -File .\scripts\restaurar.ps1 -Restaurar -Copia gestion-hogar-20261206-030000.tar.gz
#
# Antes de restaurar se hace una copia de lo que hay ahora ("...-antes-de-restaurar"),
# y la carpeta de archivos actual se aparta (datos\archivos-antes-de-restaurar-...),
# así que se puede deshacer.
# ============================================================================
param(
  [string]$Copia,
  [switch]$Probar,
  [switch]$Restaurar,
  [switch]$CopiaAhora
)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [Text.Encoding]::UTF8

function ValorEnv($nombre, $porDefecto) {
  $linea = Get-Content .env -Encoding UTF8 -ErrorAction SilentlyContinue |
           Where-Object { $_ -match "^$nombre=" } | Select-Object -First 1
  if ($linea) { return ($linea -replace "^$nombre=", '').Trim() }
  return $porDefecto
}

$estado = docker inspect -f "{{.State.Status}}" gh_copias 2>$null
if ($estado -ne "running") {
  Write-Host "El contenedor gh_copias no está en marcha. Arráncalo con: docker compose up -d copias" -ForegroundColor Red
  exit 1
}

$carpeta = ValorEnv 'COPIAS_CARPETA' './backups/semanales'
$copias = Get-ChildItem -Path $carpeta -Filter "gestion-hogar-*.tar.gz" -ErrorAction SilentlyContinue |
          Sort-Object Name -Descending

if ($CopiaAhora) {
  Write-Host "Haciendo una copia ahora (y comprobando que se puede restaurar)..."
  docker exec gh_copias node src/index.js copia manual
  if ($LASTEXITCODE -ne 0) { Write-Host "La copia ha fallado (mira el mensaje de arriba)." -ForegroundColor Red; exit 1 }
  Write-Host "Copia hecha en $carpeta" -ForegroundColor Green
  exit 0
}

if (-not $Probar -and -not $Restaurar) {
  Write-Host "`nCopias en $carpeta (de la más nueva a la más antigua):`n"
  if (-not $copias) { Write-Host "  (ninguna todavía)" }
  $copias | ForEach-Object { "  {0}   {1,8:N1} MB" -f $_.Name, ($_.Length / 1MB) } | Write-Host
  Write-Host "`nPara comprobar una:  ... restaurar.ps1 -Probar [-Copia <nombre>]"
  Write-Host "Para restaurarla:    ... restaurar.ps1 -Restaurar [-Copia <nombre>]`n"
  exit 0
}

if (-not $Copia) {
  $Copia = ($copias | Where-Object { $_.Name -notmatch 'antes-de-restaurar' } | Select-Object -First 1).Name
  if (-not $Copia) { Write-Host "No hay ninguna copia en $carpeta" -ForegroundColor Red; exit 1 }
}
if (-not (Test-Path (Join-Path $carpeta $Copia))) {
  Write-Host "No encuentro $Copia en $carpeta" -ForegroundColor Red; exit 1
}

if ($Probar) {
  Write-Host "Comprobando $Copia (no se toca nada)..."
  docker exec gh_copias node src/index.js probar $Copia
  if ($LASTEXITCODE -eq 0) { Write-Host "`nLa copia está bien y se puede restaurar." -ForegroundColor Green }
  else { Write-Host "`nLa copia tiene problemas (mira arriba)." -ForegroundColor Red; exit 1 }
  exit 0
}

# --- Restauración real -------------------------------------------------------
Write-Host "`nVas a RESTAURAR la copia $Copia." -ForegroundColor Yellow
Write-Host "Los documentos, fotos y PDF actuales se sustituirán por los de esa copia."
Write-Host "(Antes se guarda una copia de lo que hay ahora, por si hay que deshacerlo.)`n"
$respuesta = Read-Host "Escribe RESTAURAR para continuar"
if ($respuesta -ne "RESTAURAR") { Write-Host "Cancelado. No se ha tocado nada."; exit 0 }

Write-Host "1. Copia de seguridad de lo que hay ahora"
docker exec gh_copias node src/index.js copia antes-de-restaurar | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host "No se pudo hacer la copia previa. Por seguridad, no se restaura." -ForegroundColor Red; exit 1
}

Write-Host "2. Parando la app, la API y n8n"
docker compose stop web api archivos n8n | Out-Null

Write-Host "3. Restaurando $Copia"
docker exec gh_copias node src/index.js restaurar $Copia
$resultado = $LASTEXITCODE

Write-Host "4. Arrancando de nuevo"
docker compose start api archivos web n8n | Out-Null

if ($resultado -eq 0) { Write-Host "`nRestauración terminada. Abre la app y comprueba tus documentos." -ForegroundColor Green }
else { Write-Host "`nLa restauración falló (mira el mensaje de arriba). La copia previa está en $carpeta" -ForegroundColor Red; exit 1 }
