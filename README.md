# gestion-hogar

Aplicación personal y autohospedada para gestionar las cosas de casa: documentos y
caducidades, inventario por ubicaciones y gastos en EUR y GBP.

Corre en Docker en un PC con Windows 11 y se usa desde el móvil por HTTPS, dentro de
la red privada de Tailscale.

| Servicio | Para qué | Dirección local |
|---|---|---|
| PostgreSQL 16 | Datos | `127.0.0.1:5432` |
| PostgREST | API REST con login | <http://localhost:3000> |
| n8n | Automatizaciones y avisos | <http://localhost:5678> |
| App web (PWA) | Interfaz para el móvil y el PC | <http://localhost:8080> |

## Empezar

1. Sigue la [guía de arranque](docs/GUIA_ARRANQUE.md).
2. Tras cada `git pull`, aplica los cambios de la base de datos:
   `powershell -ExecutionPolicy Bypass -File .\scripts\migrar.ps1`
3. Comprueba que todo funciona:
   `powershell -ExecutionPolicy Bypass -File .\scripts\verificar.ps1`

## Documentación

- [Dossier del proyecto](docs/DOSSIER.md): objetivos, arquitectura, modelo de datos,
  decisiones y hoja de ruta.
- [Guía de arranque](docs/GUIA_ARRANQUE.md): instalación paso a paso en Windows 11 + WSL2.
- [Guía de la Fase 2](docs/GUIA_FASE2.md): app en el móvil y avisos de caducidad por correo.
- [Frontend](frontend/README.md): cómo está organizada la app y cómo añadir un módulo.

## Estado

Fase 2: app web con el módulo de documentos y avisos diarios por correo.
Siguiente: Fase 3 (archivos adjuntos y copias automáticas).
