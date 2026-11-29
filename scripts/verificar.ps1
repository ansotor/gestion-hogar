# ============================================================================
# gestion-hogar · comprobación de las Fases 1, 2 y 3
#
# Uso (desde la carpeta del proyecto, en PowerShell):
#   powershell -ExecutionPolicy Bypass -File .\scripts\verificar.ps1
#
# Lee APP_USUARIO y APP_CLAVE del .env. Con -PedirClave pregunta la contraseña.
#
# Comprueba que PostgreSQL está sano, que la API rechaza peticiones sin
# sesión, que el login funciona, que /documentos devuelve [] y que n8n responde.
# Desde la Fase 2, también que la app web y su paso a la API funcionan.
# ============================================================================
param(
  [string]$Api = "http://localhost:3000",
  [string]$N8n = "http://localhost:5678",
  [string]$Web = "http://localhost:8080",
  [string]$Usuario,
  [switch]$PedirClave
)

$ErrorActionPreference = "Continue"
$fallos = 0

function Ok($texto)    { Write-Host "  [OK]    $texto" -ForegroundColor Green }
function Fallo($texto) { Write-Host "  [FALLO] $texto" -ForegroundColor Red; $script:fallos++ }

function CodigoHttp($url, $cabeceras) {
  try {
    $r = Invoke-WebRequest -Uri $url -Headers $cabeceras -UseBasicParsing
    return [int]$r.StatusCode
  } catch {
    if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
    return 0
  }
}

function ValorEnv($nombre) {
  $linea = Get-Content .env -Encoding UTF8 -ErrorAction SilentlyContinue |
           Where-Object { $_ -match "^$nombre=" } | Select-Object -First 1
  if ($linea) { return ($linea -replace "^$nombre=", '').Trim() }
  return $null
}

if (-not $Usuario) {
  $Usuario = ValorEnv 'APP_USUARIO'
  if (-not $Usuario) { $Usuario = Read-Host "Usuario" }
}

Write-Host "`n1. Contenedores"
foreach ($c in "gh_postgres", "gh_api", "gh_n8n", "gh_web") {
  $estado = docker inspect -f "{{.State.Status}}" $c 2>$null
  if ($estado -eq "running") { Ok "$c en marcha" } else { Fallo "$c no está en marcha ($estado)" }
}
$salud = docker inspect -f "{{.State.Health.Status}}" gh_postgres 2>$null
if ($salud -eq "healthy") { Ok "PostgreSQL saludable" } else { Fallo "PostgreSQL no está saludable ($salud)" }

Write-Host "`n2. API sin sesión (debe rechazarse)"
$codigo = CodigoHttp "$Api/documentos" @{}
if ($codigo -eq 401) { Ok "GET /documentos sin token -> 401" } else { Fallo "GET /documentos sin token devolvió $codigo (se esperaba 401)" }

Write-Host "`n3. Login"
$clave = $null
if (-not $PedirClave) { $clave = ValorEnv 'APP_CLAVE' }
if (-not $clave) {
  $seguro = Read-Host "Contraseña de '$Usuario'" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
  $clave = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

$cuerpo = [Text.Encoding]::UTF8.GetBytes((@{ usuario = $Usuario; clave = $clave } | ConvertTo-Json))
$token = $null
try {
  $sesion = Invoke-RestMethod -Method Post -Uri "$Api/rpc/login" -ContentType "application/json; charset=utf-8" -Body $cuerpo
  $token = $sesion.token
  Ok "Login correcto (la sesión caduca el $($sesion.expira))"
} catch {
  Fallo "Login rechazado: $($_.Exception.Message)"
}

if ($token) {
  Write-Host "`n4. API con sesión"
  $cab = @{ Authorization = "Bearer $token" }
  try {
    $r = Invoke-WebRequest -Uri "$Api/documentos" -Headers $cab -UseBasicParsing
    if ($r.Content.Trim() -eq "[]") { Ok "GET /documentos -> []" } else { Ok "GET /documentos -> $($r.Content.Length) bytes de datos" }
    $monedas = Invoke-RestMethod -Uri "$Api/monedas" -Headers $cab
    Ok ("Monedas disponibles: " + (($monedas | ForEach-Object { $_.codigo }) -join ", "))
  } catch {
    Fallo "La API con token falló: $($_.Exception.Message)"
  }
}

Write-Host "`n5. n8n"
$codigo = CodigoHttp "$N8n/healthz" @{}
if ($codigo -eq 200) { Ok "n8n responde en $N8n" } else { Fallo "n8n no responde en $N8n (código $codigo)" }

Write-Host "`n6. App web (Fase 2)"
$codigo = CodigoHttp "$Web/" @{}
if ($codigo -eq 200) { Ok "La app responde en $Web" } else { Fallo "La app no responde en $Web (código $codigo). ¿Hiciste 'docker compose up -d --build web'?" }
$codigo = CodigoHttp "$Web/manifest.webmanifest" @{}
if ($codigo -eq 200) { Ok "Manifiesto de la PWA disponible" } else { Fallo "Falta el manifiesto de la PWA (código $codigo)" }
$codigo = CodigoHttp "$Web/api/documentos" @{}
if ($codigo -eq 401) { Ok "La app llega a la API (401 sin sesión, como debe)" } else { Fallo "La app no llega a la API por /api/ (código $codigo)" }

Write-Host "`n7. Archivos adjuntos y copias (Fase 3)"
foreach ($c in "gh_archivos", "gh_copias") {
  $estado = docker inspect -f "{{.State.Status}}" $c 2>$null
  if ($estado -eq "running") { Ok "$c en marcha" } else { Fallo "$c no está en marcha ($estado). ¿Hiciste 'docker compose up -d --build'?" }
}
$codigo = CodigoHttp "$Web/archivos/salud" @{}
if ($codigo -eq 200) { Ok "La app llega al servicio de archivos" } else { Fallo "La app no llega a /archivos/ (código $codigo)" }
$copias = docker exec gh_copias wget -qO- http://localhost:8091/salud 2>$null
if ($copias -match '"ok":true') { Ok "El servicio de copias responde" } else { Fallo "El servicio de copias no responde" }
if ($token) {
  try {
    $ultima = Invoke-RestMethod -Uri "$Api/copias_seguridad?order=iniciada_en.desc&limit=1" -Headers @{ Authorization = "Bearer $token" }
    if (-not $ultima) { Write-Host "  [INFO]  Aún no se ha hecho ninguna copia semanal." }
    elseif ($ultima[0].correcta) { Ok "Última copia correcta: $($ultima[0].nombre_archivo)" }
    else { Fallo "La última copia falló: $($ultima[0].mensaje)" }
  } catch { Fallo "No se pudo leer el historial de copias: $($_.Exception.Message)" }
}

Write-Host ""
if ($fallos -eq 0) {
  Write-Host "Todo correcto." -ForegroundColor Green
} else {
  Write-Host "$fallos comprobación(es) fallida(s). Revisa 'docker compose logs'." -ForegroundColor Yellow
  exit 1
}
