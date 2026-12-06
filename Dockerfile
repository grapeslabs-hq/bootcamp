# Bootcamp: the landing page and every course (static, built in the first stage) plus the Node server that signs people
# in and stores their progress. The server has no npm dependencies; the build stage needs marked, highlight.js,
# mermaid, gray-matter and esbuild.

# ---- build the site: validate every course, compile lessons, bundle the UI ----
FROM node:26.14.0-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY core ./core
COPY courses ./courses
ARG BUILD_VERSION=docker
RUN BUILD_VERSION="$BUILD_VERSION" node core/tools/build-site.mjs dist

# ---- runtime: plain Node, no node_modules ----
FROM node:26.14.0-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 DATA_DIR=/data WEB_ROOT=/app/dist
COPY package.json ./
COPY server ./server
COPY --from=build /app/dist ./dist
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# node directly (not npm), so SIGTERM reaches the server
CMD ["node", "server/index.js"]
