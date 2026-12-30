# syntax=docker/dockerfile:1
FROM oven/bun:1.3.14-slim AS builder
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
    for i in 1 2 3 4 5; do bun install --filter 'web-landing' && exit 0; sleep 3; done; exit 1

COPY packages packages
COPY apps/web-landing apps/web-landing

WORKDIR /app/apps/web-landing
# kosong = dihitung di browser dari alamat halaman
ARG VITE_APP_URL=
ENV VITE_APP_URL=$VITE_APP_URL
ARG VITE_DOWNLOAD_URL=
ENV VITE_DOWNLOAD_URL=$VITE_DOWNLOAD_URL
RUN bun run build

# halaman statis, jadi konfigurasi bawaan nginx sudah cukup
FROM nginx:alpine
COPY --from=builder /app/apps/web-landing/dist /usr/share/nginx/html
EXPOSE 80
