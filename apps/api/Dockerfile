FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/worker/package.json ./apps/worker/
COPY apps/api/package.json ./apps/api/

RUN pnpm install --filter @pulseai/api... --prod=false --frozen-lockfile || pnpm install --filter @pulseai/api... --prod=false

COPY packages/shared ./packages/shared
COPY apps/worker ./apps/worker
COPY apps/api ./apps/api
COPY config ./config

RUN pnpm --filter @pulseai/shared build && pnpm --filter @pulseai/worker build && pnpm --filter @pulseai/api build

EXPOSE 4000
CMD ["node", "apps/api/dist/index.js"]
