FROM node:22-alpine AS builder

WORKDIR /app

ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY server/package.json ./server/
COPY web/package.json ./web/

RUN npm install --workspaces --include-workspace-root

COPY packages/shared ./packages/shared
COPY web ./web

RUN npm --workspace=packages/shared run build && npm --workspace=web run build

FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY web/package.json ./web/

RUN npm install --omit=dev --workspace=packages/shared --workspace=web --include-workspace-root

COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/web/.next ./web/.next
COPY --from=builder /app/web/next.config.ts ./web/next.config.ts

EXPOSE 3000
CMD ["npm", "--workspace=web", "run", "start"]
