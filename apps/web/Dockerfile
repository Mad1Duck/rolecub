# syntax=docker/dockerfile:1
FROM oven/bun:1.3.14-slim AS builder
WORKDIR /app

COPY package.json bun.lock tsconfig.json turbo.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/radar/package.json apps/radar/package.json
COPY apps/desktop/package.json apps/desktop/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/ui/package.json packages/ui/package.json
# unduhan bisa putus: diulang, dan cachenya dipertahankan antar build
RUN --mount=type=cache,id=bun-cache,target=/root/.bun/install/cache \
    for i in 1 2 3 4 5; do bun install --filter 'web' && exit 0; sleep 3; done; exit 1

COPY packages packages
COPY apps/web apps/web

WORKDIR /app/apps/web
# kosong = tombol unduh di halaman perkenalan tidak tampil
ARG VITE_DOWNLOAD_URL=
ENV VITE_DOWNLOAD_URL=$VITE_DOWNLOAD_URL
RUN bun run build

FROM nginx:alpine
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
ENV API_UPSTREAM=http://api:3000
ENV TRUSTED_PROXY=127.0.0.1
ENV REAL_IP_HEADER=X-Forwarded-For
# hanya variabel di atas yang diganti, variabel nginx lain dibiarkan
ENV NGINX_ENVSUBST_FILTER="^(API_UPSTREAM|TRUSTED_PROXY|REAL_IP_HEADER)$"
COPY apps/web/nginx.conf /etc/nginx/templates/default.conf.template
EXPOSE 80
