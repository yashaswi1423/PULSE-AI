FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/worker/package.json ./apps/worker/

RUN pnpm install --filter @pulseai/worker...

COPY packages/shared ./packages/shared
COPY apps/worker ./apps/worker
COPY config ./config

RUN pnpm --filter @pulseai/shared build && pnpm --filter @pulseai/worker build

CMD ["node", "apps/worker/dist/index.js"]
