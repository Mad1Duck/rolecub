# syntax=docker/dockerfile:1
FROM oven/bun:1.3.14-slim AS dasar
WORKDIR /app

COPY package.json bun.lock tsconfig.json turbo.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/web-landing/package.json apps/web-landing/package.json
COPY apps/radar/package.json apps/radar/package.json
COPY apps/desktop/package.json apps/desktop/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/ui/package.json packages/ui/package.json
# unduhan bisa putus: diulang, dan cachenya dipertahankan antar build
RUN --mount=type=cache,id=bun-cache,target=/root/.bun/install/cache \
    for i in 1 2 3 4 5; do bun install --filter 'api' && exit 0; sleep 3; done; exit 1

COPY packages/core packages/core
COPY apps/api apps/api

WORKDIR /app/apps/api

# proses terpisah yang menjalankan program Python (tanpa paket tambahan)
FROM dasar AS pekerja
RUN apt-get update && apt-get install -y --no-install-recommends python3 ca-certificates tzdata && rm -rf /var/lib/apt/lists/*
COPY apps/radar /app/apps/radar
CMD ["bun", "src/pekerja.ts"]

FROM dasar AS api
EXPOSE 3000
CMD ["bun", "src/index.ts"]
