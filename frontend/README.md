# Frontend · Gestión Hogar (PWA)

React 19 + Vite + Tailwind CSS 4, instalable como app (vite-plugin-pwa).
Habla directamente con PostgREST en `/api` usando el token del login.

## Estructura

```text
src/
├── main.jsx            # Punto de entrada
├── App.jsx             # Login o layout + módulo activo según la ruta
├── core/               # Común a todos los módulos
│   ├── api.js          # Cliente HTTP: token, errores en español, sesión caducada
│   ├── sesion.jsx      # Login/logout, sesión guardada en el navegador
│   ├── router.js       # Rutas por hash: #/documentos/<id>
│   ├── modulos.js      # Registro de módulos (navegación)
│   ├── Layout.jsx      # Cabecera, barra inferior (móvil) y lateral (PC)
│   ├── ui.jsx          # Botones, campos, avisos, diálogo
│   ├── iconos.jsx      # Iconos SVG
│   └── fechas.js       # Formato de fechas y "faltan X días"
└── modules/
    ├── documentos/     # Fase 2
    ├── inventario/     # Fase 4 (aparece como "pronto")
    └── gastos/         # Fase 5 (aparece como "pronto")
```

## Añadir un módulo

1. Crea `src/modules/<nombre>/index.js`:

   ```js
   export default { id: 'vehiculos', nombre: 'Vehículos', Icono, activo: true, Pantalla }
   ```

   `Pantalla` recibe `ruta` (p. ej. `['vehiculos', 'nuevo']`).
2. Añádelo a la lista de `src/core/modulos.js`.
3. Si necesita tablas nuevas, créalas en el esquema `api`: PostgREST las publica
   solas y el usuario de la app tiene permisos por defecto.

## Desarrollo (opcional)

Con la API corriendo en `localhost:3000`:

```bash
npm install
npm run dev      # http://localhost:5173, reenvía /api a localhost:3000
npm run build    # genera dist/
```

En producción no hace falta Node: `docker compose up -d --build web` compila y sirve
la app con nginx en `127.0.0.1:8080`.
