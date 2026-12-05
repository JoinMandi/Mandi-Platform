# syntax=docker/dockerfile:1

# ── deps ─────────────────────────────────────────────────────
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ── build ────────────────────────────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ── migrator (one-off ECS/SSM command) ───────────────────────
FROM node:22-alpine AS migrator
WORKDIR /app
ENV NODE_ENV=production \
    NODE_EXTRA_CA_CERTS=/app/certs/global-bundle.pem
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY db ./db
COPY certs ./certs
# One-off staging reset (README, "Staging reset"). Refuses any database but staging.
COPY scripts/staging-reset.mjs ./scripts/staging-reset.mjs
CMD ["sh", "-c", "node db/provision.mjs && npx node-pg-migrate up -m db/migrations && node db/seed.mjs"]

# ── runtime ──────────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup -S nodejs && adduser -S nextjs -G nodejs
COPY --from=builder /app/public ./public
COPY --from=builder /app/certs ./certs
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
