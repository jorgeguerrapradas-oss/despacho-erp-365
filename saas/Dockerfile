# Imagen de producción del despacho: compila web + API y sirve ambas desde un único proceso Node.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY server server
COPY web web
RUN npm run build -w server && npm run build -w web && npm prune --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production PORT=4000 STORAGE_DIR=/datos/documentos TZ=Europe/Madrid
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/server/dist server/dist
COPY server/migrations server/migrations
COPY --from=build /app/web/dist web/dist
RUN mkdir -p /datos/documentos && chown -R node:node /datos
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:4000/api/salud || exit 1
CMD ["node", "server/dist/index.js"]
