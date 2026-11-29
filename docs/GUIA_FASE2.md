# Guía de la Fase 2 · App en el móvil y avisos por correo

Esta guía parte de la Fase 1 ya funcionando (PostgreSQL, API y n8n en Docker, y
HTTPS por Tailscale). Al terminar tendrás:

- La aplicación **Gestión Hogar** instalada en el móvil como una app más.
- El módulo de **Documentos**: alta, edición, días que faltan para cada caducidad y
  avisos de color (caducado, urgente, por renovar, vigente).
- Un **correo diario a las 08:00** con los documentos caducados o por renovar.

Todos los comandos se ejecutan en **PowerShell**, dentro de `C:\Proyectos\gestion-hogar`.

---

## 1. Descargar la nueva versión

```powershell
cd C:\Proyectos\gestion-hogar
git pull
powershell -ExecutionPolicy Bypass -File .\scripts\migrar.ps1
```

`migrar.ps1` hace una copia de seguridad en `backups\` y aplica los cambios pendientes
de la base de datos (carpeta `migraciones/`). Se puede ejecutar siempre tras un
`git pull`: si no hay nada nuevo, no hace nada. No toca el `.env`.

## 2. Compilar y arrancar la app

```powershell
docker compose up -d --build web
```

La primera vez tarda unos minutos (Docker descarga Node, instala las dependencias y
compila la app). No necesitas instalar Node en Windows.

Comprueba que todo va bien:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verificar.ps1
```

Los apartados nuevos son los del punto **6. App web**. También puedes abrir
<http://localhost:8080> en el navegador del PC y entrar con tu usuario.

## 3. Publicar la app por HTTPS con Tailscale

La API ya está publicada en `/api` y n8n en el puerto `8443`. Falta la raíz `/`:

```powershell
tailscale serve --bg http://127.0.0.1:8080
tailscale serve status
```

`tailscale serve status` debe mostrar tres entradas: `/` → `8080`, `/api` → `3000` y
`:8443` → `5678`. La ruta `/api` sigue yendo directa a la API, así que no cambia nada
de lo que ya funcionaba.

## 4. Instalar la app en el Galaxy S25 Ultra

1. Con Tailscale conectado en el móvil, abre en **Chrome**
   `https://aitor-server.tail79d4ee.ts.net/`.
2. Entra con tu usuario y contraseña de la aplicación (los de `APP_USUARIO` y
   `APP_CLAVE`). La sesión dura 30 días (`JWT_DIAS_VALIDEZ`).
3. Menú **⋮ → Añadir a pantalla de inicio → Instalar**.

A partir de ahí se abre a pantalla completa desde su icono. Cuando publique una
versión nueva, basta con `git pull` y `docker compose up -d --build web`: la app del
móvil se actualiza sola la próxima vez que la abras.

> Si usas Samsung Internet en vez de Chrome, la opción es **Menú → Añadir página a →
> Pantalla de inicio**.

## 5. Avisos de caducidad por correo

El flujo está en `n8n/avisos_caducidad.json`. Cada día a las 08:00 (hora de Madrid)
busca los documentos **caducados** o **por renovar** y, si hay alguno, te manda un solo
correo con la lista y un enlace a cada documento. Si no hay nada, no manda nada.

Un documento entra en "por renovar" cuando faltan menos días que su **aviso con
antelación** (30 por defecto, se cambia en cada documento). Los caducados se repiten
cada día hasta que actualices la fecha de caducidad o borres el documento.

Desde la app decides qué recibes:

- **Ajustes → Avisos de caducidad**: activa o desactiva el correo. WhatsApp aparece
  como "pronto". Con todo desactivado no se envía nada.
- En cada documento, **Avisarme de este documento**: desmárcalo para que no aparezca
  en los avisos (en la lista se ve con una campana tachada).

### 5.1 Crear una contraseña de aplicación de Gmail

n8n envía el correo a través de tu Gmail con una contraseña especial que solo sirve
para esto (no es tu contraseña normal y la puedes revocar cuando quieras).

1. Tu cuenta de Google necesita la **verificación en dos pasos** activada:
   <https://myaccount.google.com/signinoptions/twosv>.
2. Abre <https://myaccount.google.com/apppasswords>, escribe un nombre como
   `n8n gestion-hogar` y pulsa **Crear**.
3. Copia la contraseña de 16 letras que aparece (sin los espacios). Solo se muestra
   una vez.

### 5.2 Crear las credenciales en n8n

1. Entra en n8n: `https://aitor-server.tail79d4ee.ts.net:8443`. Si es la primera vez,
   te pedirá crear la **cuenta de propietario** (correo, nombre y contraseña; es una
   cuenta local de tu PC, no de n8n.cloud).
2. Si aún no la tienes (paso 6 de la guía de arranque), crea la credencial de la base
   de datos: **Credentials → Add credential → Postgres**, de nombre **`gestion-hogar`**:

   | Campo | Valor |
   |---|---|
   | Host | `db` |
   | Database | `gestion_hogar` |
   | User | `automatizacion` |
   | Password | el valor de `N8N_DB_PASSWORD` de tu `.env` |
   | Port | `5432` |
   | SSL | `Disable` |

   Al guardar debe decir *Connection tested successfully*.
3. **Credentials → Add credential → SMTP** y rellena:

   | Campo | Valor |
   |---|---|
   | User | tu dirección de Gmail |
   | Password | la contraseña de aplicación del paso anterior |
   | Host | `smtp.gmail.com` |
   | Port | `465` |
   | SSL/TLS | activado |

4. Ponle de nombre **`Gmail (SMTP)`** y guárdala.

### 5.3 Importar y configurar el flujo

1. En n8n: **Workflows → Create workflow →** menú **⋯ → Import from File…** y elige
   `C:\Proyectos\gestion-hogar\n8n\avisos_caducidad.json`.
2. Abre el nodo **Configuración** y cambia los tres valores `CAMBIA_ESTO`:

   | Campo | Valor |
   |---|---|
   | `correo_destino` | la dirección donde quieres recibir los avisos |
   | `correo_remitente` | `Gestión Hogar <tu Gmail>` (debe ser el mismo Gmail de la credencial) |
   | `app_url` | `https://aitor-server.tail79d4ee.ts.net` |

3. Abre los nodos **Ajustes de avisos** y **Documentos que requieren atención** y, en
   *Credential*, elige la credencial de Postgres `gestion-hogar`.
4. Abre el nodo **Enviar correo** y elige la credencial **Gmail (SMTP)**.
5. Pulsa **Save**.

### 5.4 Probarlo y activarlo

1. Crea en la app un documento de prueba que caduque dentro de pocos días.
2. En n8n pulsa **Execute workflow** (usa el disparador *Probar ahora*). Debe llegarte
   el correo en unos segundos. Revisa también la carpeta de spam la primera vez.
3. Activa el flujo con el interruptor **Active** (en n8n 2 puede aparecer como
   **Publish**). Desde ese momento se ejecutará solo cada día a las 08:00.
4. Borra el documento de prueba.

Si un día quieres comprobar si se envió, en n8n tienes **Executions** con el
historial de cada ejecución.

---

## Problemas frecuentes

**La app dice "No hay conexión con el servidor"**: Tailscale no está conectado en el
móvil, o el PC está apagado o dormido.

**La app no se actualiza tras un `git pull`**: comprueba que hiciste
`docker compose up -d --build web` (con `--build`). Después cierra la app del móvil
del todo y vuelve a abrirla.

**`Execute workflow` falla en "Enviar correo" con "Invalid login"**: la contraseña de
aplicación está mal copiada o la verificación en dos pasos no está activa. Crea otra
contraseña de aplicación y vuelve a guardarla en la credencial.

**`Execute workflow` no llega a "Enviar correo"**: no hay ningún documento caducado o
por renovar, así que no hay nada que enviar. Es lo esperado.

**`tailscale serve` muestra un error al añadir `/`**: comprueba con
`tailscale serve status` que no había ya otra cosa publicada en `/`. Si la había,
`tailscale serve --https=443 / off` la quita y vuelves a lanzar el comando del paso 3.
