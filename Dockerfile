# ==========================================================================
# Dockerfile cho Backend NestJS API-Only (Render / Koyeb / Fly.io / VPS)
# Frontend tĩnh được triển khai riêng trên Cloudflare Pages
# ==========================================================================
FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json tsconfig.server.json nest-cli.json ./
RUN npm ci

COPY server ./server
RUN npm run build:api && npm prune --omit=dev

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV SERVE_FRONTEND=false
ENV PORT=5000

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist-server ./dist-server
COPY database ./database
COPY server.js ./

RUN mkdir -p /app/uploads
EXPOSE 5000

CMD ["npm", "run", "start:server"]
