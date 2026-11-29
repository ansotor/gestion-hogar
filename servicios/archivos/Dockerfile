# gestion-hogar · servicio de archivos y de copias de seguridad
# Una sola imagen para dos contenedores (gh_archivos y gh_copias): cambia el
# modo con el que arranca (ver docker-compose.yml).
#
# Parte de la MISMA imagen que la base de datos, así pg_dump y pg_restore son
# exactamente de su versión, y se le añade Node (sin dependencias externas).
FROM node:22-alpine AS node

FROM postgres:16-alpine
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY package.json ./
COPY src ./src
ENV NODE_ENV=production
# Sin el arranque de PostgreSQL de la imagen base: aquí solo se usan sus herramientas.
ENTRYPOINT []
CMD ["node", "src/index.js", "archivos"]
