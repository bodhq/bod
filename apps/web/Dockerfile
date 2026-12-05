# Stable build metadata allows identical dependency layers across profiles.
ARG SOURCE_DATE_EPOCH=0
# Produkční image pro Next.js web.
# Používá Next.js standalone output — self-contained server bundle bez pnpm symlinků.
# API klient se během buildu generuje z uloženého OpenAPI kontraktu.

FROM python:3.12-alpine3.22 AS assembly
WORKDIR /workspace
ARG BOD_MODULES=all
COPY scripts/modules.py scripts/modules.py
COPY packages/modules packages/modules
COPY apps/web apps/web/
RUN python scripts/modules.py --kind web --root apps/web --modules "$BOD_MODULES"

FROM node:22-alpine3.22 AS builder

ENV NEXT_TELEMETRY_DISABLED=1

WORKDIR /workspace

ARG API_INTERNAL_URL=http://api:8000
ENV API_INTERNAL_URL=${API_INTERNAL_URL}

RUN corepack enable

# Závislosti (layer cache — přeinstaluje se jen při změně package souborů)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json .npmrc ./
COPY apps/web/package.json apps/web/
COPY packages/api-client/package.json packages/api-client/
COPY packages/config-typescript/package.json packages/config-typescript/
RUN pnpm install --frozen-lockfile

# Zdrojový kód + build
COPY --from=assembly /workspace/apps/web apps/web/
COPY packages/api-client packages/api-client/
COPY packages/config-typescript packages/config-typescript/
COPY apps/api/schema/openapi.json apps/api/schema/
RUN pnpm gen:client
RUN pnpm --filter @bod/web build \
    && find /workspace/apps/web/.next/standalone/node_modules -exec touch -h -t 197001010000.00 {} +

# --- Runner image ---
# Standalone output obsahuje vše potřebné — node_modules zkopírované Next.js buildem.
FROM alpine:3.22 AS runner

RUN apk add --no-cache libstdc++ ca-certificates
COPY --from=builder /usr/local/bin/node /usr/local/bin/node

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

WORKDIR /app

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

# Keep common Next/React dependencies separate from profile-specific server code.
COPY --from=builder --chown=nextjs:nodejs /workspace/apps/web/.next/standalone/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /workspace/apps/web/.next/standalone/apps ./apps
COPY --from=builder --chown=nextjs:nodejs /workspace/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /workspace/apps/web/public ./apps/web/public
COPY --from=assembly --chown=nextjs:nodejs /workspace/apps/web/modules.json /app/modules.json

USER nextjs

EXPOSE 3000
CMD ["node", "apps/web/server.js"]
