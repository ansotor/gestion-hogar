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

## Empezar

1. Sigue la [guía de arranque](docs/GUIA_ARRANQUE.md).
2. Comprueba que todo funciona:
   `powershell -ExecutionPolicy Bypass -File .\scripts\verificar.ps1`

## Documentación

- [Dossier del proyecto](docs/DOSSIER.md): objetivos, arquitectura, modelo de datos,
  decisiones y hoja de ruta.
- [Guía de arranque](docs/GUIA_ARRANQUE.md): instalación paso a paso en Windows 11 + WSL2.

## Estado

Fase 1 (infraestructura base). La PWA llega en la Fase 2.
