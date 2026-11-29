# Guía de la Fase 3 · Fotos y PDF de los documentos, y copias de seguridad

Esta guía parte de la Fase 2 funcionando (app en el móvil y avisos por correo). Al
terminar tendrás:

- En cada documento, el apartado **Fotos y PDF**: haces una foto con el móvil (por
  las dos caras si hace falta) o adjuntas un PDF, y lo puedes ver o descargar cuando
  lo necesites.
- Los archivos se guardan **en tu PC**, en la carpeta
  `C:\Proyectos\gestion-hogar\datos\archivos`. No se suben a Google Drive, a Gmail
  ni a ningún otro sitio en Internet.
- Una **copia de seguridad cada domingo a las 03:00** con la base de datos y todas
  las fotos y PDF, en `C:\Proyectos\gestion-hogar\backups\semanales`. Cada copia se
  **comprueba restaurándola** en una base de datos de prueba, y te llega un correo
  con el resultado. Se guardan las 8 últimas (dos meses).

Todos los comandos se ejecutan en **PowerShell**, dentro de `C:\Proyectos\gestion-hogar`.

---

## 1. Descargar la nueva versión y aplicar los cambios

```powershell
cd C:\Proyectos\gestion-hogar
git pull
powershell -ExecutionPolicy Bypass -File .\scripts\migrar.ps1
```

`migrar.ps1` hace antes una copia de la base de datos en `backups\` y aplica la
migración `002_archivos_adjuntos.sql`. Tus documentos no se tocan.

## 2. Construir y arrancar los servicios nuevos

```powershell
docker compose up -d --build
```

La primera vez tarda unos minutos: construye la app y el servicio nuevo de archivos
(`gh_archivos`) y de copias (`gh_copias`). Después comprueba que todo va bien:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\verificar.ps1
```

El apartado nuevo es el **7. Archivos adjuntos y copias**. Es normal que diga
"Aún no se ha hecho ninguna copia semanal" hasta el paso 4.

No hace falta tocar `tailscale serve`: los archivos van por la misma dirección que
la app (`https://aitor-server.tail79d4ee.ts.net/archivos/…`).

## 3. Probar las fotos desde el móvil

1. Abre la app en el móvil. Si ya estaba abierta, ciérrala del todo y vuelve a
   abrirla para que se actualice.
2. Entra en un documento (por ejemplo el DNI). Verás el apartado **Fotos y PDF**.
3. Pulsa **Hacer foto**: se abre la cámara. Haz la foto y pulsa ✓.
   La foto se reduce sola antes de subirse (unos 0,5-1,5 MB en vez de los 5-12 MB
   que saca el S25 Ultra), con calidad de sobra para leer el documento.
4. Para un PDF que tengas en el móvil (por ejemplo una póliza descargada), pulsa
   **Subir archivo** y elígelo.
5. Toca una miniatura para verla en grande. Desde ahí puedes **Descargar** o
   **Quitar**.

También puedes añadir fotos al crear un documento nuevo: aparecen marcadas como
"sin subir" y se suben al pulsar **Guardar**. En la lista, los documentos con
archivos llevan un clip 📎.

Se admiten PDF y fotos (JPG, PNG, WEBP y HEIC), de hasta 25 MB cada uno.

## 4. Activar la copia de seguridad semanal en n8n

Usa las mismas credenciales que ya creaste para los avisos (`Gmail (SMTP)`).

1. Entra en n8n: `https://aitor-server.tail79d4ee.ts.net:8443`.
2. **Workflows → Create workflow →** menú **⋯ → Import from File…** y elige
   `C:\Proyectos\gestion-hogar\n8n\copia_semanal.json`.
3. Abre el nodo **Configuración** y cambia los dos valores `CAMBIA_ESTO` por los
   mismos que pusiste en el flujo de avisos (`correo_destino` y `correo_remitente`).
   Si solo quieres correo cuando algo falle, desmarca `avisar_si_todo_bien`.
4. Abre el nodo **Enviar correo** y elige la credencial **Gmail (SMTP)**.
5. Pulsa **Save**.
6. Pulsa **Execute workflow** (usa *Probar ahora*). En menos de un minuto te debe
   llegar el correo **"Gestión Hogar: copia semanal correcta"**.
7. Pulsa **Publish** (o el interruptor **Active**). Desde ahora se hará sola cada
   domingo a las 03:00.

En la app, **Ajustes → Copia de seguridad** muestra la fecha de la última copia y si
la restauración se comprobó.

> **El PC tiene que estar encendido** el domingo a las 03:00. Si estaba apagado, esa
> semana no hay copia (en **Ajustes** verás un aviso si pasan más de 8 días sin una). Puedes
> hacer una en cualquier momento con *Probar ahora* en n8n o con el comando del
> apartado 5.

## 5. Ver, comprobar y restaurar copias

Todo con un solo script:

```powershell
# Ver las copias que hay
powershell -ExecutionPolicy Bypass -File .\scripts\restaurar.ps1

# Hacer una copia ahora mismo
powershell -ExecutionPolicy Bypass -File .\scripts\restaurar.ps1 -CopiaAhora

# Comprobar la última copia sin tocar nada (la restaura en una base de prueba)
powershell -ExecutionPolicy Bypass -File .\scripts\restaurar.ps1 -Probar

# RESTAURAR la última copia (te pedirá que escribas RESTAURAR)
powershell -ExecutionPolicy Bypass -File .\scripts\restaurar.ps1 -Restaurar

# Restaurar una copia concreta
powershell -ExecutionPolicy Bypass -File .\scripts\restaurar.ps1 -Restaurar -Copia gestion-hogar-20261206-030000.tar.gz
```

Al restaurar, el script:

1. Hace antes una copia de lo que hay ahora (`…-antes-de-restaurar.tar.gz`).
2. Para la app, la API y n8n.
3. Comprueba la copia elegida y, si está bien, sustituye la base de datos y la
   carpeta de archivos. La carpeta anterior no se borra: queda apartada como
   `datos\archivos-antes-de-restaurar-<fecha>`.
4. Vuelve a arrancarlo todo.

### Qué hay dentro de cada copia

Cada copia es un único archivo `gestion-hogar-AAAAMMDD-HHMMSS.tar.gz` que se puede
abrir con 7-Zip o con el Explorador de Windows 11:

- `base.dump`: la base de datos completa.
- `manifiesto.json`: la fecha, cuántos registros hay de cada cosa y la huella de
  cada archivo para comprobar que nada se ha dañado.
- `archivos\`: todas las fotos y PDF, tal cual.

### Recomendado: una segunda copia fuera del PC

Las copias están en el mismo disco que los datos: protegen de borrados y errores,
pero no de que se rompa o se roben el PC. Copia de vez en cuando la carpeta
`backups\semanales` a un disco USB. Si quieres que las copias vayan directamente a
otro disco, añade al `.env`:

```text
COPIAS_CARPETA=D:/CopiasGestionHogar
```

y ejecuta `docker compose up -d copias`.

Guarda también, en el USB, una copia del archivo `.env`: tiene las contraseñas que
hacen falta para reinstalar en otro PC.

---

## Problemas frecuentes

**Al subir una foto dice "No hay conexión con el servidor"**: Tailscale no está
conectado en el móvil, o el PC está apagado o dormido.

**"Solo se admiten PDF y fotos"**: el archivo no es un PDF ni una imagen (por
ejemplo un `.docx`). Guárdalo como PDF y súbelo de nuevo.

**La miniatura sale en blanco**: las fotos HEIC no se pueden previsualizar en
Chrome; aparecen con un icono. Se pueden descargar y abrir normalmente.

**"Enlace caducado" al abrir un PDF**: los enlaces a los archivos duran unos 15
minutos por seguridad. Vuelve atrás y abre el documento de nuevo.

**El correo de la copia dice que falló**: abre n8n, entra en
**Executions** y mira el mensaje del nodo *Hacer copia y probarla*. Si dice
`ECONNREFUSED`, el contenedor de copias no está en marcha:
`docker compose up -d copias`.
