# Guía de arranque · Fase 1 (Windows 11 + WSL2)

Esta guía deja funcionando la infraestructura base en tu PC: PostgreSQL, la API
(PostgREST, con login) y n8n, y te permite entrar desde el móvil por HTTPS con
Tailscale. Calcula entre 45 y 90 minutos la primera vez.

Todos los comandos son para **PowerShell** salvo que se indique otra cosa.

---

## 0. Requisitos (una sola vez)

| Herramienta | Cómo instalar | Cómo comprobar |
|---|---|---|
| WSL2 | `wsl --install` en PowerShell como administrador, y reinicia | `wsl --status` → "Versión predeterminada: 2" |
| Docker Desktop | <https://www.docker.com/products/docker-desktop/> o `winget install Docker.DockerDesktop` | `docker version` muestra *Client* y *Server* |
| Git | `winget install Git.Git` | `git --version` |
| Tailscale (PC) | `winget install Tailscale.Tailscale` | `tailscale status` |
| Tailscale (móvil) | Google Play → *Tailscale*, con la **misma cuenta** que en el PC | Ves el PC en la lista de la app |

En Docker Desktop, revisa en **Settings**:

- **General → Use the WSL 2 based engine**: activado.
- **General → Start Docker Desktop when you sign in to your computer**: activado,
  para que todo arranque solo al encender el PC.

En Tailscale para Windows, activa **Run unattended** (menú del icono → Preferences)
para que el PC siga accesible aunque cierres sesión.

---

## 1. Limpiar los contenedores antiguos de n8n

Tenías contenedores de pruebas (`aitorhotmail`, `distracted_euler`,
`gracious_shockley`, `zen_greider`). Antes de borrarlos, mira qué hay:

```powershell
docker ps -a --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"
```

Si no aparece ninguno de ellos, sáltate este paso.

**¿Tienen flujos que quieras conservar?** Si alguno tiene workflows útiles,
expórtalos primero (cambia `NOMBRE` por el nombre del contenedor):

```powershell
docker start NOMBRE
docker exec NOMBRE n8n export:workflow --all --output=/home/node/flujos.json
docker cp NOMBRE:/home/node/flujos.json .\flujos-NOMBRE.json
```

Cuando lo tengas claro, bórralos (esto **no se puede deshacer**):

```powershell
docker rm -f aitorhotmail distracted_euler gracious_shockley zen_greider
```

Los volúmenes con datos de esos contenedores siguen existiendo. Puedes verlos con
`docker volume ls` y borrar los que reconozcas como de esas pruebas con
`docker volume rm NOMBRE_VOLUMEN`. Si dudas, déjalos: no molestan.

Comprueba que el puerto de n8n ha quedado libre (no debe salir nada):

```powershell
docker ps --filter "publish=5678"
```

---

## 2. Descargar el proyecto

```powershell
New-Item -ItemType Directory -Force C:\Proyectos | Out-Null
cd C:\Proyectos
git clone https://github.com/ansotor/gestion-hogar.git
cd gestion-hogar
```

> Mientras la Fase 1 esté en revisión (PR #1 sin fusionar), cambia a su rama:
> `git checkout claude/project-thread-t4cvn9`

> Si ya tenías una carpeta `C:\Proyectos\vida-app` de pruebas, puedes dejarla
> donde está; este proyecto no la usa.

---

## 3. Crear el archivo `.env` con tus secretos

```powershell
Copy-Item .env.example .env
```

Genera un secreto aleatorio con este comando (ejecútalo una vez por cada valor
que tengas que rellenar):

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') })
```

Abre el archivo con `notepad .env` y rellena:

| Variable | Qué poner |
|---|---|
| `POSTGRES_PASSWORD` | Un secreto generado |
| `AUTHENTICATOR_PASSWORD` | Otro secreto generado |
| `N8N_DB_PASSWORD` | Otro secreto generado (lo usarás en el paso 6) |
| `JWT_SECRET` | Otro secreto generado |
| `N8N_ENCRYPTION_KEY` | Otro secreto generado. **Guárdalo también en tu gestor de contraseñas** |
| `APP_USUARIO` | Tu usuario para la app (minúsculas, sin espacios), p. ej. `aitor` |
| `APP_CLAVE` | La contraseña con la que entrarás en la app. Elige una larga |
| `TAILSCALE_HOST` | Déjalo así por ahora; lo rellenas en el paso 7 |

Guarda el archivo. El `.env` **nunca** se sube a GitHub.

> Importante: `APP_USUARIO`, `APP_CLAVE` y las contraseñas de la base de datos
> solo se aplican la **primera vez** que se crea la base de datos. Si las cambias
> después en el `.env`, no tendrán efecto (ver *Problemas frecuentes*).

---

## 4. Arrancar los contenedores

```powershell
docker compose pull
docker compose up -d
docker compose ps
```

Deberías ver tres contenedores: `gh_postgres` (*healthy*), `gh_api` y `gh_n8n`.
La primera vez, comprueba que la base de datos se creó bien:

```powershell
docker compose logs db | Select-String "gestion-hogar"
```

Debe aparecer: `gestion-hogar: credenciales y usuario 'aitor' creados.`

---

## 5. Verificar la API

### Opción rápida: script de comprobación

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verificar.ps1
```

Lee tu usuario y contraseña (`APP_USUARIO`, `APP_CLAVE`) del `.env` y comprueba
todo. Si prefieres escribir la contraseña, añade `-PedirClave`. Al final debe decir
**"Todo correcto. La Fase 1 está lista."**

### Opción manual

Sin sesión, la API debe **rechazar** la petición (código 401):

```powershell
curl.exe -i http://localhost:3000/documentos
```

Con sesión debe devolver una lista vacía:

```powershell
$s = Invoke-RestMethod -Method Post http://localhost:3000/rpc/login -ContentType "application/json" -Body '{"usuario":"aitor","clave":"TU_CLAVE"}'
Invoke-RestMethod http://localhost:3000/documentos -Headers @{ Authorization = "Bearer $($s.token)" }
```

El segundo comando no muestra nada porque aún no hay documentos (la API devuelve `[]`).

---

## 6. Configurar n8n

> Si ya hiciste el paso 7 (`N8N_SECURE_COOKIE=true`), entra por
> `https://<tu-pc>.ts.net:8443` en lugar de `localhost`, o verás el aviso de
> "secure cookie".

1. Abre <http://localhost:5678> en el navegador del PC.
2. Crea la cuenta de propietario de n8n (correo y contraseña; es local, no se envía a nadie).
3. Ve a **Credentials → Add credential → Postgres** y rellena:

   | Campo | Valor |
   |---|---|
   | Host | `db` |
   | Database | `gestion_hogar` |
   | User | `automatizacion` |
   | Password | el valor de `N8N_DB_PASSWORD` de tu `.env` |
   | Port | `5432` |
   | SSL | `Disable` |

4. Pulsa **Save**. Debe aparecer *Connection tested successfully*.
5. (Opcional) Crea un workflow con *Manual Trigger* + nodo *Postgres → Execute Query* con
   `SELECT * FROM api.documentos_estado;` y ejecútalo. Debe terminar sin errores.

---

## 7. Acceso seguro desde el móvil (HTTPS con Tailscale)

Los puertos de Docker solo escuchan en el propio PC (`127.0.0.1`). Tailscale los
publica por HTTPS **solo dentro de tu red privada**, con certificado válido, que es
lo que necesita la PWA para instalarse y usar la cámara.

1. En la consola de Tailscale (<https://login.tailscale.com/admin/dns>) activa
   **MagicDNS** y, más abajo, **HTTPS Certificates**. Hazlo **antes** del paso 3:
   si no, `tailscale serve` no da error, sino que muestra un enlace
   `https://login.tailscale.com/f/serve?...` y se queda esperando. Si te pasa, abre
   ese enlace, aprueba Serve y HTTPS, y el comando continuará solo.
2. Averigua el nombre completo de tu PC:

   ```powershell
   tailscale status --json | ConvertFrom-Json | ForEach-Object { $_.Self.DNSName.TrimEnd('.') }
   ```

   Algo como `pc-casa.tail1234.ts.net`.
3. Publica la API y n8n:

   ```powershell
   tailscale serve --bg --set-path /api http://127.0.0.1:3000
   tailscale serve --bg --https=8443 http://127.0.0.1:5678
   tailscale serve status
   ```

4. Pon ese nombre en el `.env` (`TAILSCALE_HOST=pc-casa.tail1234.ts.net`) y cambia
   `N8N_SECURE_COOKIE=true`. Después aplica el cambio:

   ```powershell
   docker compose up -d n8n
   ```

5. Prueba desde el **móvil**, con Tailscale conectado:
   - `https://pc-casa.tail1234.ts.net/api/` → muestra un JSON con la descripción de
     la API (solo aparece `/rpc/login`, porque no has iniciado sesión).
   - `https://pc-casa.tail1234.ts.net:8443` → pantalla de login de n8n.

La primera visita puede tardar unos segundos mientras Tailscale emite el certificado.

> Si `/api/` devolviera un error 404 en lugar del JSON, publica la API en su propio
> puerto: `tailscale serve --bg --https=10000 http://127.0.0.1:3000` y usa
> `https://pc-casa.tail1234.ts.net:10000/`.

---

## 8. Copia de seguridad manual (y prueba de restauración)

La copia automática semanal llega en la Fase 3. Mientras tanto, puedes hacerla a mano:

```powershell
New-Item -ItemType Directory -Force backups | Out-Null
$f = "gestion_hogar_$(Get-Date -Format yyyyMMdd_HHmm).dump"
docker exec gh_postgres pg_dump -U postgres -Fc -f /tmp/$f gestion_hogar
docker cp gh_postgres:/tmp/$f .\backups\$f
```

> No uses `docker exec ... > archivo` en PowerShell: corrompe los archivos binarios.

Comprobar que la copia se puede restaurar (en una base de datos aparte, sin tocar la real):

```powershell
docker cp .\backups\$f gh_postgres:/tmp/restaurar.dump
docker exec gh_postgres createdb -U postgres prueba_restauracion
docker exec gh_postgres pg_restore -U postgres -d prueba_restauracion /tmp/restaurar.dump
docker exec gh_postgres psql -U postgres -d prueba_restauracion -c "SELECT count(*) FROM api.documentos;"
docker exec gh_postgres dropdb -U postgres prueba_restauracion
```

---

## Uso diario

| Quiero… | Comando |
|---|---|
| Ver el estado | `docker compose ps` |
| Ver los registros | `docker compose logs -f api` (o `db`, `n8n`) |
| Reiniciar | `docker compose restart` |
| Parar todo | `docker compose down` |
| Actualizar tras cambios del repositorio | `git pull` y `docker compose up -d` |

> ⚠️ `docker compose down -v` **borra la base de datos y n8n**. No lo uses salvo
> que quieras empezar de cero.

---

## Problemas frecuentes

**"port is already allocated"**: otro programa usa el puerto 3000, 5432 o 5678.
Para ver cuál: `netstat -ano | findstr :5678`. Si es un contenedor antiguo, bórralo
(paso 1). Si tienes otro PostgreSQL instalado en Windows, cambia en
`docker-compose.yml` la línea `"127.0.0.1:5432:5432"` por `"127.0.0.1:5433:5432"`.

**Cambié el `.env` y no se aplica**: los scripts de `init-db/` solo se ejecutan con la
base de datos vacía. Mientras no tengas datos reales, puedes empezar de cero con
`docker compose down -v` y `docker compose up -d`.

**Olvidé la contraseña de la app**:

```powershell
docker exec -it gh_postgres psql -U postgres -d gestion_hogar -c "UPDATE auth.usuarios SET clave_hash = crypt('NUEVA_CLAVE', gen_salt('bf', 12)) WHERE usuario = 'aitor';"
```

**Quiero cambiar `JWT_SECRET`**: cámbialo en el `.env` y también en la base de datos,
y reinicia la API. Todas las sesiones abiertas se cerrarán.

```powershell
docker exec -it gh_postgres psql -U postgres -d gestion_hogar -c "UPDATE auth.secretos SET valor = 'NUEVO_SECRETO' WHERE clave = 'jwt_secret';"
docker compose up -d api
```

**`bad interpreter` o `\r: command not found` en los logs de `db`**: el repositorio se
descargó con finales de línea de Windows. El archivo `.gitattributes` lo evita, pero si
ocurre: `git rm --cached -r . ; git reset --hard` y vuelve a arrancar con
`docker compose down -v` y `docker compose up -d`.

**n8n muestra un aviso de "secure cookie"**: estás entrando por `http://` con
`N8N_SECURE_COOKIE=true`. Entra por la dirección HTTPS de Tailscale, o vuelve a
ponerlo a `false` mientras pruebas en local.
