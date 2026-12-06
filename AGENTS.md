# gestion-hogar

Aplicación personal y autohospedada para gestionar las cosas de casa: documentos y caducidades, inventario por ubicaciones y gastos en EUR y GBP. Contexto común para cualquier IA; `CLAUDE.md` solo lo importa. Protocolo general de trabajo: `ansotor/protocolo-ia`.

## Estado actual (2026-12-06)
- En `main`: Fase 2 (app web con el módulo de documentos y avisos diarios por correo, con preferencias de avisos).
- Sin fusionar: la rama `claude/project-thread-lukncr` tiene la Fase 3 (fotos y PDF en los documentos, copia semanal comprobada). Tiene el PR 4 abierto; revisarlo y fusionarlo antes de empezar la Fase 4.
- Siguiente paso: fusionar la Fase 3; después, Fase 4 (inventario jerárquico del hogar).

Al terminar una sesión, actualiza esta sección.

## Antes de tocar nada
1. Lee `README.md` y `docs/DOSSIER.md` (objetivos, arquitectura, modelo de datos, decisiones y hoja de ruta).
2. Comprueba las ramas con `git branch -a`: hay trabajo de fases en ramas `claude/project-thread-*` que puede no estar en `main`.
3. Tras cada `git pull`, aplica los cambios de base de datos con `scripts\migrar.ps1` y comprueba con `scripts\verificar.ps1`.

## Mapa de archivos
- `frontend/`: app web (PWA), con un módulo por área; ver `frontend/README.md`.
- `migraciones/` e `init-db/`: base de datos PostgreSQL.
- `n8n/`: automatizaciones y avisos.
- `scripts/`: migrar, verificar y (en la rama de Fase 3) restaurar.
- `docs/`: dossier, guía de arranque y guía de la Fase 2.

## Reglas
- Corre en Docker en un PC con Windows 11 y se usa desde el móvil por HTTPS dentro de la red privada de Tailscale.
- No subas a GitHub `.env`, contraseñas, tokens ni copias de la base de datos (`*.dump`). Solo `.env.example`.
- Las copias de la base de datos y los archivos adjuntos no van a Git. Si se guardan en Drive, que sea una copia de respaldo, no una fuente de trabajo.
- Trabaja en ramas y propón un PR; no hagas push a `main` sin que Aitor lo pida.
