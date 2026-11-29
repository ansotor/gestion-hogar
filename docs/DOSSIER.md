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
- **Archivos separados de los datos.** Los PDFs, fotos y tickets se registran en una
  tabla `archivos` que admite ruta local, identificador de Google Drive o ambos
  (ver *Decisiones pendientes*).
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

### `archivos`

`id`, `nombre_original`, `tipo_mime`, `tamano_bytes`, `sha256` (único, evita
duplicados), `ruta_local`, `drive_file_id`. Obliga a tener al menos una de las dos
ubicaciones. Lo referencian `documentos.archivo_id`, `inventario.foto_archivo_id` y
`ubicaciones.foto_archivo_id` (`ON DELETE SET NULL`).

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
├── docker-compose.yml        # db, api, n8n
├── init-db/                  # Se ejecuta solo al crear la base de datos
│   ├── 01_esquema.sql        # Esquemas, tablas, vistas, disparadores
│   ├── 02_seguridad.sql      # Roles, permisos, login y JWT
│   ├── 03_datos_iniciales.sql# Monedas, categorías y métodos de pago
│   └── 04_credenciales.sh    # Contraseñas, secreto JWT y usuario inicial
├── scripts/
│   └── verificar.ps1         # Comprobación de la Fase 1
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

### Pendientes

- **Dónde viven los archivos.** Opción A (recomendada): carpeta local en el PC
  (`archivos/`), con Google Drive como copia de seguridad. Opción B: solo Google
  Drive, como en el dossier original. El esquema admite ambas (`ruta_local` y
  `drive_file_id`), así que se decide en la Fase 3 sin migraciones.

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

### Fase 2 · Primer módulo: Documentos y renovaciones ← *actual* (ver [guía](GUIA_FASE2.md))

- [x] Proyecto frontend (React + Vite + Tailwind, PWA) en `frontend/`.
- [x] Núcleo `src/core/`: pantalla de login, cliente HTTP con token, navegación modular.
- [x] Módulo `documentos`: alta, edición, días restantes y estados de alerta
      (a partir de `documentos_estado`).
- [ ] Gestión de categorías desde la app (pendiente; de momento se usan las del arranque).
- [x] Publicar la PWA en `https://<pc>.ts.net/` con `tailscale serve`.
- [x] Flujo diario en n8n (08:00) que avisa de documentos `por_renovar` o `caducado`.

### Fase 3 · Archivos y copias de seguridad

- [ ] Decidir dónde viven los archivos (ver *Pendientes*).
- [ ] Webhook en n8n para recibir archivos desde la PWA, guardarlos y registrar
      `ruta_local` y/o `drive_file_id` en `archivos`.
- [ ] Credenciales OAuth2 de Google Drive en n8n; carpetas `/GestionHogar/Documentos`,
      `/GestionHogar/Inventario` y `/GestionHogar/Backups`.
- [ ] Copia semanal automática (`pg_dump` comprimido + archivos) a Drive, y prueba
      de restauración mensual.

### Fase 4 · Inventario jerárquico del hogar

- [ ] Vista en árbol de ubicaciones anidadas.
- [ ] Alta rápida de objetos con foto desde la cámara del móvil.
- [ ] Buscador por nombre, categoría y ubicación.
- [ ] Avisos de fin de garantía.

### Fase 5 · Gastos multimoneda

- [ ] Registro manual de gastos y gestión de recurrentes.
- [ ] Importación de CSV de Revolut (EUR y GBP) sin duplicados.
- [ ] Analítica mensual por categoría y moneda.
