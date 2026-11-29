# Dossier de proyecto: gestion-hogar

Plataforma modular de gestión personal y del hogar, autohospedada.
*(Antes llamada `vida-app`. Versión revisada tras la primera revisión técnica, noviembre de 2026.)*

## 1. Visión general y objetivos

Una aplicación web progresiva (**PWA**) modular, autohospedada en un PC con
Windows 11 (WSL2 + Docker), para centralizar la gestión diaria del hogar con
control total sobre los datos y el código.

### Requisitos clave

- **Autohospedaje y privacidad.** Todo corre en contenedores Docker en el PC de
  casa. Ningún puerto queda abierto a la red local ni a Internet: los servicios
  escuchan solo en `127.0.0.1` y se publican por HTTPS dentro de la red privada de
  Tailscale (`tailscale serve`). El móvil (Samsung Galaxy S25 Ultra) entra por ahí.
- **Acceso con sesión.** La API exige un token JWT obtenido con usuario y
  contraseña. Las peticiones sin sesión solo pueden llamar al login.
- **Arquitectura modular.** Núcleo común (`core`) y módulos independientes
  (documentos, inventario, gastos; en el futuro vehículos, salud, mantenimiento…).
  Una tabla nueva en el esquema `api` queda disponible al instante en la API para el
  usuario autenticado, sin programar backend.
- **Datos estructurados en PostgreSQL**, con integridad referencial y catálogos
  normalizados (categorías, monedas, métodos de pago) en lugar de texto libre.
- **Archivos separados de los datos y en casa.** Los PDFs, fotos y tickets se guardan
  en una carpeta del PC (`datos/archivos`), nunca en la nube, y se registran en la
  tabla `archivos`. Solo el servicio de archivos puede darlos de alta o borrarlos.
- **Automatización desacoplada con n8n**: avisos de caducidad, ingesta de archivos,
  importación de extractos y copias de seguridad.

---

## 2. Arquitectura técnica

Cuatro capas orquestadas con **Docker Compose** (`docker-compose.yml`):

| Capa | Contenedor | Imagen | Puerto (solo local) |
|---|---|---|---|
| Datos | `gh_postgres` | `postgres:16-alpine` | `127.0.0.1:5432` |
| API REST | `gh_api` | `postgrest/postgrest:v16.6` | `127.0.0.1:3000` |
| Automatización | `gh_n8n` | `n8nio/n8n:2.49.8` | `127.0.0.1:5678` |
| Interfaz (PWA React + Vite + Tailwind) | `gh_web` | `nginx:1.27-alpine` (compilada con Docker) | `127.0.0.1:8080` |
| Archivos adjuntos | `gh_archivos` | `gestion-hogar-archivos` (Node + cliente PostgreSQL 16) | ninguno (solo vía `gh_web`, `/archivos/`) |
| Copias de seguridad | `gh_copias` | la misma imagen, otro modo | ninguno (solo red interna, `copias:8091`) |

- **PostgreSQL** guarda sus datos en un volumen de Docker (`pg_data`), no en una
  carpeta de Windows: sobre NTFS da problemas de permisos y rendimiento. Las copias
  de seguridad se hacen con `pg_dump`, así que no hace falta acceder a esos archivos.
- **PostgREST** publica el esquema `api`. Se conecta con el rol `authenticator`, que
  cambia a `web_anon` (sin token) o `app_usuario` (con token válido).
- **n8n** se conecta a PostgreSQL por la red interna `gh_net` (host `db`) con su propio
  rol `automatizacion`, que puede leer y escribir en `api` pero no ve usuarios ni secretos.
- **HTTPS** mediante `tailscale serve` en el PC:
  - `https://<pc>.<tailnet>.ts.net/api/` → API
  - `https://<pc>.<tailnet>.ts.net:8443/` → n8n
  - `https://<pc>.<tailnet>.ts.net/` → PWA (Fase 2)

### Seguridad

| Rol | Uso | Permisos |
|---|---|---|
| `authenticator` | Conexión de PostgREST | Ninguno propio; solo cambia de rol |
| `web_anon` | Peticiones sin token | Solo `POST /rpc/login` |
| `app_usuario` | Peticiones con token | Lectura y escritura en `api.*` |
| `automatizacion` | n8n | Igual que `app_usuario`, con contraseña propia |
| `servicio_archivos` | `gh_archivos` (token propio de 60 s firmado con el secreto JWT) | Único que da de alta archivos (`api.registrar_archivo`) y recoge los que hay que borrar del disco |

- La app y n8n solo pueden **leer** `archivos`, `documento_archivos` y
  `copias_seguridad`. Subir y quitar pasa por `gh_archivos`, que comprueba el token
  de la sesión, identifica el tipo de archivo por su contenido (PDF, JPG, PNG, WEBP,
  HEIC; nunca por el nombre) y limita el tamaño (25 MB).
- Los archivos se ven con **enlaces firmados que caducan** (15-25 min), porque `<img>`
  y el visor de PDF de Chrome no pueden enviar el token.
- `gh_copias` usa el superusuario de PostgreSQL (necesita `pg_dump` completo y crear
  la base de prueba) y por eso no se publica ni pasa por nginx: solo n8n lo alcanza.

- Contraseñas guardadas con `bcrypt` (pgcrypto). El login espera 1 s tras un fallo
  para frenar intentos por fuerza bruta.
- Tokens HS256 firmados dentro de PostgreSQL; validez configurable (`JWT_DIAS_VALIDEZ`,
  30 días por defecto).
- Los secretos viven en `.env` (excluido de Git) y, el de JWT, también en
  `auth.secretos`, que no se publica en la API.

---

## 3. Modelo de datos

Esquema `api` (publicado) y esquema `auth` (privado). Todas las claves son UUID.
Las tablas principales tienen `creado_en` y `actualizado_en` (este último se
actualiza solo).

### Catálogos

- **`monedas`**: `codigo` (ISO 4217, PK), `nombre`, `simbolo`. Iniciales: EUR, GBP.
- **`categorias`**: `id`, `ambito` (`documento` | `inventario` | `gasto`), `nombre`,
  `padre_id` (subcategorías del mismo ámbito), `color`, `icono`, `activa`.
  Nombre único por ámbito y nivel, sin distinguir mayúsculas. Una clave compuesta
  `(categoria_id, categoria_ambito)` impide asignar, por ejemplo, una categoría de
  gastos a un documento.
- **`metodos_pago`**: `id`, `nombre`, `tipo` (`efectivo`, `tarjeta`, `cuenta`,
  `transferencia`, `domiciliacion`, `otro`), `moneda`, `activo`.

### `archivos` y `documento_archivos` (Fase 3)

`archivos`: `id`, `cliente`, `propietario`, `nombre_original`, `tipo_mime`,
`tamano_bytes`, `sha256`, `ruta_local`, `drive_file_id` (sin uso; se mantiene por
compatibilidad). La huella es única **por cliente y propietario**: subir dos veces la
misma foto no la duplica, pero dos clientes nunca comparten fichero.

En disco: `datos/archivos/<cliente>/<usuario>/<año>/<mes>/<id>.<ext>`. El nombre es
el `id` de la fila, así que la base de datos y la carpeta se pueden cuadrar siempre.

`documento_archivos` (`documento_id`, `archivo_id`): varios archivos por documento.
Vista `documento_adjuntos` para la app; `documentos_estado` añade `adjuntos` (número).
`documentos.archivo_id` queda obsoleto.

Al quitar el último enlace a un archivo (o borrar su documento), un disparador borra
la fila y deja la ruta en `auth.archivos_por_borrar`; `gh_archivos` borra el fichero
al momento o en su barrido cada 10 minutos.

### `copias_seguridad` (Fase 3)

Una fila por copia: fechas, `correcta`, `restauracion_probada`, `nombre_archivo`,
`tamano_bytes`, `num_archivos`, `resumen` (JSON) y `mensaje`. La escribe `gh_copias`;
la app la muestra en Ajustes.

### `ubicaciones` (jerarquía del hogar)

`id`, `nombre`, `tipo` (`vivienda`, `estancia`, `mueble`, `balda`, `cajon`, `caja`,
`otro`), `padre_id` (`ON DELETE RESTRICT`), `notas`, `foto_archivo_id`.
Un disparador impide ciclos (una ubicación dentro de sí misma). Nombre único entre
hermanos.

### `documentos` (trámites, pólizas y renovaciones)

`id`, `titulo`, `categoria_id` (obligatoria), `numero_referencia`, `titular`,
`fecha_emision`, `fecha_caducidad` (≥ emisión), `dias_preaviso` (30 por defecto),
`archivo_id`, `notas`.

Vista **`documentos_estado`**: añade `categoria`, `dias_restantes` y `estado`
(`sin_caducidad`, `vigente`, `por_renovar`, `caducado`). La usarán la PWA y el aviso
diario de n8n.

### `inventario` (objetos y garantías)

`id`, `nombre`, `categoria_id`, `ubicacion_id` (obligatoria, `RESTRICT`),
`cantidad` (≥ 1), `valor_estimado`, `moneda`, `marca`, `modelo`, `numero_serie`,
`fecha_compra`, `garantia_hasta`, `documento_id` (factura/garantía, `SET NULL`),
`foto_archivo_id`, `notas`. Índice de búsqueda de texto en español sobre nombre y notas.

### `gastos_recurrentes` (suscripciones, recibos, seguros)

`id`, `concepto`, `importe`, `moneda`, `categoria_id`, `metodo_pago_id`,
`periodicidad` (`semanal` … `anual`), `dia_cobro`, `fecha_inicio`, `fecha_fin`,
`activo`, `documento_id` (contrato o póliza), `notas`.
Es la *regla*; cada cargo real va a `gastos`.

### `gastos` (movimientos reales, multimoneda)

`id`, `fecha`, `concepto`, `importe` (positivo = gasto, negativo = devolución o
ingreso), `moneda`, `categoria_id`, `metodo_pago_id`, `recurrente_id`,
`documento_id` (ticket), `origen` (`manual`, `revolut_csv`, `otro_csv`, `n8n`),
`id_externo`, `notas`.

- **Sin duplicados al importar**: `UNIQUE (origen, id_externo)`. Para Revolut,
  `id_externo` será una huella (hash) de fecha + descripción + importe + moneda +
  saldo. Reimportar el mismo CSV no duplica:
  `POST /gastos?on_conflict=origen,id_externo` con `Prefer: resolution=ignore-duplicates`.
- Vista **`gastos_resumen_mensual`**: total y número de movimientos por mes, moneda y
  categoría.

### Esquema `auth` (privado)

- `usuarios`: `usuario`, `clave_hash` (bcrypt), `rol`, `activo`.
- `secretos`: secreto JWT y días de validez.

### API de sesión

- `POST /rpc/login` `{"usuario": "...", "clave": "..."}` → `{"token": "...", "expira": "..."}`
- `GET /rpc/yo` (con token) → `{"usuario": "..."}`

---

## 4. Estructura del repositorio

```text
gestion-hogar/
├── .env.example              # Plantilla de variables (copiar a .env)
├── .gitattributes            # Fuerza finales de línea LF en scripts de contenedor
├── .gitignore
├── docker-compose.yml        # db, api, n8n, web, archivos, copias
├── init-db/                  # Se ejecuta solo al crear la base de datos
│   ├── 01_esquema.sql        # Esquemas, tablas, vistas, disparadores
│   ├── 02_seguridad.sql      # Roles, permisos, login y JWT
│   ├── 03_datos_iniciales.sql# Monedas, categorías y métodos de pago
│   └── 04_credenciales.sh    # Contraseñas, secreto JWT y usuario inicial
├── migraciones/              # Cambios de esquema numerados (001, 002…)
├── n8n/                      # Flujos: avisos_caducidad.json, copia_semanal.json
├── servicios/
│   └── archivos/             # Servicio de adjuntos y de copias (Node, sin dependencias)
├── scripts/
│   ├── migrar.ps1            # Aplica migraciones pendientes (con copia previa)
│   ├── restaurar.ps1         # Ver, hacer, comprobar y restaurar copias
│   └── verificar.ps1         # Comprobación de todas las fases
├── docs/
│   ├── DOSSIER.md            # Este documento
│   └── GUIA_ARRANQUE.md      # Guía paso a paso para Windows 11
└── frontend/                 # Fase 2: PWA React + Vite + Tailwind
    └── src/
        ├── core/             # Cliente API, sesión, layout, navegación
        ├── modules/
        │   ├── documentos/
        │   ├── inventario/
        │   └── gastos/
        └── App.jsx           # Registro de rutas y módulos activos
```

---

## 5. Decisiones

### Tomadas

| Tema | Decisión | Motivo |
|---|---|---|
| Seguridad de la API | Login con JWT; sin escritura anónima | Cualquier equipo de la red podría leer y modificar los datos |
| Exposición | Puertos solo en `127.0.0.1` + `tailscale serve` | HTTPS válido (necesario para PWA y cámara) sin abrir puertos |
| Categorías | Tablas de catálogo con claves foráneas | Las erratas no rompen filtros ni analítica |
| Importación CSV | `origen` + `id_externo` únicos | Reimportar no duplica movimientos |
| Recurrentes | Tabla `gastos_recurrentes` aparte | Separa la regla de los cargos reales |
| Datos de PostgreSQL | Volumen de Docker, no carpeta NTFS | Evita errores de permisos en Windows |
| Backups | Crear **y probar** la restauración | Una copia sin probar no es una copia |
| Avisos de caducidad | Correo diario a las 08:00 desde n8n vía SMTP de Gmail (contraseña de aplicación) | Elegido por Aitor; sin proyecto de Google Cloud ni OAuth |
| Servir la PWA | Contenedor nginx (`gh_web`, `127.0.0.1:8080`) compilado con Docker; `tailscale serve /` | No hace falta Node en Windows; misma dirección que la API, sin CORS |
| Cambios de esquema | Carpeta `migraciones/` numerada, registro en `auth.migraciones`, `scripts/migrar.ps1` | `init-db` solo corre con la base vacía |
| Preferencias de avisos | `api.ajustes_avisos` (canales) + `documentos.avisar`; WhatsApp aplazado | Elegido por Aitor: solo correo por ahora |
| Navegación de la app | Rutas por `#` y registro de módulos en `src/core/modulos.js` | Sin dependencias; un módulo nuevo es una carpeta y una línea |
| Dónde viven los archivos | Carpeta local del PC (`datos/archivos`), sin Google Drive ni Gmail | Aitor no quiere sus documentos en la nube. Se descartó también mandarlos por correo a Gmail y pedirlos con n8n: sería otra copia en la nube |
| Subida de archivos | Servicio propio `gh_archivos` (Node sin dependencias) detrás de nginx, en vez de un webhook de n8n | Comprueba la sesión, el tipo real del archivo y el tamaño; n8n no está pensado para servir archivos a la app |
| Fotos del móvil | Se reducen en el navegador a 2.560 px (JPEG 85 %) antes de subir | Una foto del S25 Ultra pasa de 5-12 MB a ~1 MB; sigue siendo legible |
| Copias de seguridad | `gh_copias` hace `pg_dump` + archivos en un `.tar.gz` con manifiesto de huellas, lo **restaura en una base temporal** para comprobarlo, guarda 8 y lo registra; n8n lo lanza los domingos a las 03:00 y avisa por correo | Una copia sin probar no es una copia. n8n 2 no permite ejecutar comandos, así que el trabajo lo hace un contenedor aparte |
| Restauración | `scripts/restaurar.ps1` (copia previa, para servicios, restaura, aparta la carpeta anterior) | Reversible y sin comandos de Docker a mano |

### Pendientes

- **Copia fuera del PC.** Las copias semanales están en el mismo disco. Recomendado:
  llevar `backups\semanales` a un USB de vez en cuando, o apuntar `COPIAS_CARPETA` a
  un disco externo. Si algún día se acepta la nube, debería ser una copia **cifrada
  en el PC** antes de subirla.
- **Dónde vive el servidor.** El PC está en el dormitorio y Aitor lo apaga por la
  noche (ruido). Con el PC apagado no hay app, ni avisos de las 08:00, ni copia del
  domingo a las 03:00. Opciones: mover el PC, un miniPC silencioso, o cambiar las
  horas de los flujos.

---

## 6. Hoja de ruta

### Fase 1 · Infraestructura base y verificación ✅

- [ ] Limpiar los contenedores antiguos de n8n (`aitorhotmail`, `distracted_euler`,
      `gracious_shockley`, `zen_greider`).
- [ ] Clonar el repositorio en `C:\Proyectos\gestion-hogar` y crear el `.env`.
- [ ] `docker compose up -d` y verificar (`scripts/verificar.ps1`):
  - PostgreSQL saludable (`gh_postgres`).
  - API rechaza peticiones sin sesión (401) y, con sesión, `GET /documentos` → `[]`.
  - n8n operativo con la credencial Postgres conectada al host `db`.
- [ ] HTTPS con `tailscale serve` y acceso desde el móvil.
- [ ] Primera copia manual y prueba de restauración.

### Fase 2 · Primer módulo: Documentos y renovaciones ✅ (ver [guía](GUIA_FASE2.md))

- [x] Proyecto frontend (React + Vite + Tailwind, PWA) en `frontend/`.
- [x] Núcleo `src/core/`: pantalla de login, cliente HTTP con token, navegación modular.
- [x] Módulo `documentos`: alta, edición, días restantes y estados de alerta
      (a partir de `documentos_estado`).
- [ ] Gestión de categorías desde la app (pendiente; de momento se usan las del arranque).
- [x] Publicar la PWA en `https://<pc>.ts.net/` con `tailscale serve`.
- [x] Flujo diario en n8n (08:00) que avisa de documentos `por_renovar` o `caducado`.

### Fase 3 · Archivos y copias de seguridad ← *actual* (ver [guía](GUIA_FASE3.md))

- [x] Archivos en una carpeta local del PC, sin nube.
- [x] Fotos (cámara del móvil) y PDFs adjuntos a cada documento: ver, descargar, quitar.
- [x] Servicio `gh_archivos` con control de sesión, tipo y tamaño.
- [x] Copia semanal automática (base de datos + archivos) lanzada por n8n, con
      **prueba de restauración en cada copia** y correo con el resultado.
- [x] `scripts/restaurar.ps1` para comprobar y restaurar, probado de punta a punta.
- [ ] Copia fuera del PC (USB o disco externo).

### Fase 4 · Inventario jerárquico del hogar

- [ ] Vista en árbol de ubicaciones anidadas.
- [ ] Alta rápida de objetos con foto desde la cámara del móvil.
- [ ] Buscador por nombre, categoría y ubicación.
- [ ] Avisos de fin de garantía.

### Fase 5 · Gastos multimoneda

- [ ] Registro manual de gastos y gestión de recurrentes.
- [ ] Importación de CSV de Revolut (EUR y GBP) sin duplicados.
- [ ] Analítica mensual por categoría y moneda.

---

## 7. Marca blanca y varios clientes (plataforma para transfronterizos)

Aitor quiere reutilizar esta base como producto de **marca blanca para trabajadores
transfronterizos**: primero en **ASCTEG** y después a otros clientes (Gibraltar es un
mercado prioritario). Hoy es una instalación de un solo usuario. Lo que ya está
preparado y lo que habría que cambiar:

### Ya preparado (Fase 3)

- **Archivos aislados por cliente y usuario**: columnas `archivos.cliente` y
  `archivos.propietario`, carpeta `datos/archivos/<cliente>/<usuario>/…`, huella única
  por propietario, y el servicio solo da enlaces a archivos del usuario de la sesión.
- **Identificador de cliente configurable** (`CLIENTE_ID` en `.env`, `principal` por
  defecto). El servicio ya lee un `cliente` del token si viene: cuando el login lo
  incluya, no hay que tocar el servicio.
- **Nada fijo a `aitor`**: usuario, cliente, carpetas de datos y de copias, tamaño
  máximo y número de copias son variables de entorno.
- Servicios sin dependencias externas ni servicios de pago: se puede instalar en el
  servidor de cada cliente o en uno compartido.

### Por hacer para multicliente

1. **Tabla `auth.clientes`** (`id`, nombre, marca, dominio, límites) y
   `auth.usuarios.cliente`. El login añade `cliente` al token.
2. **Columna `cliente` (y `propietario` donde toque) en todas las tablas de `api`**,
   con **Row Level Security** de PostgreSQL:
   `USING (cliente = current_setting('request.jwt.claims')::json->>'cliente')`.
   Es el cambio más grande; conviene hacerlo antes de tener datos de terceros.
3. **Roles de usuario** dentro de un cliente (trabajador, gestor de la asociación,
   administrador) en vez de un único `app_usuario`.
4. **Copias por cliente**: hoy la copia es de toda la instalación. Para entregar o
   borrar los datos de un cliente (RGPD) hará falta exportar por cliente: filtrar por
   `cliente` y empaquetar su carpeta `datos/archivos/<cliente>/`.
5. **Marca blanca en la PWA**: nombre, colores (`--color-marca-*`), iconos y textos
   cargados por cliente (por dominio o por el token) en vez de fijos en
   `vite.config.js` e `index.css`.
6. **Avisos por cliente**: `ajustes_avisos` por cliente/usuario y remitente propio.
7. **Alojamiento**: para varios clientes, un servidor (o VPS en la UE) en lugar del PC
   de casa, con HTTPS público o Tailscale por cliente; cifrado del disco; registro de
   accesos. Los documentos de identidad son datos personales: hará falta contrato de
   encargado de tratamiento con cada cliente.
8. **Contenedores sin root** y límites de uso por cliente (espacio de archivos).
9. **Módulos específicos de transfronterizos**: permisos de trabajo y residencia
   (Gibraltar: tarjeta de identidad civil, permiso de trabajo, registro en ETB),
   seguridad social en dos países, fiscalidad (convenio de doble imposición), gastos en
   EUR y GBP (ya previsto en el modelo de gastos).
