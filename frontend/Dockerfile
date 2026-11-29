# gestion-hogar · PWA
# 1) Compila la aplicación con Node.  2) La sirve con nginx.
# Así en Windows no hace falta instalar Node: lo hace Docker.

FROM node:22-alpine AS compilacion
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=compilacion /app/dist /usr/share/nginx/html
EXPOSE 8080
