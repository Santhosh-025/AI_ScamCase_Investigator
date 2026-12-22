# Root multi-stage Dockerfile targeting the backend API service for PaaS platforms
# (Railway, Render, Fly.io) that build from repository root.
FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY server/package.json ./server/
COPY web/package.json ./web/

RUN npm install --workspaces --include-workspace-root

COPY packages/shared ./packages/shared
COPY server ./server

RUN npm --workspace=packages/shared run build && npm --workspace=server run build

FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY server/package.json ./server/

RUN npm install --omit=dev --workspace=packages/shared --workspace=server --include-workspace-root

COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/server/src/db/migrations ./server/dist/db/migrations

RUN mkdir -p /app/server/uploads

EXPOSE 4000
CMD ["sh", "-c", "node server/dist/db/migrate.js && node server/dist/index.js"]
