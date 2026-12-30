/** Semua sambungan hono-forge ke aplikasi ada di sini. Panggil sebelum HonoRouteBuilder.build(). */
import { upgradeWebSocket } from "hono/bun";
import { container, HonoRouteBuilder, HttpException, Ip } from "hono-forge";
import { env } from "@app/env";
import { Logger } from "@app/infra/logger";
import { RateLimitStore } from "@app/infra/rate-limit.store";
import { AkunService } from "@app/modules/akun/akun.service";
import { tokenDari } from "@app/shared/token";

HonoRouteBuilder.configure({
  webSocketUpgrader: upgradeWebSocket as never,
  exposeStack: "development",

  guardExecutor: async (c) => {
    const token = tokenDari(c);
    const pengguna = token ? await container.resolve(AkunService).dariToken(token) : null;
    if (!pengguna) throw HttpException.unauthorized("Masuk dulu");
    c.set("user", pengguna);
    return true;
  },

  rateLimiterFactory: ({ max, windowMs, keyPrefix, message, keyGenerator }) => async (c, next) => {
    const kunci = `${keyPrefix}${keyGenerator ? keyGenerator(c) : Ip(c)}`;
    if (!container.resolve(RateLimitStore).take(kunci, max, windowMs)) throw HttpException.tooManyRequests(message);
    await next();
  },

  requestLogger: ({ method, path, statusCode, durationMs, traceId }) => {
    if (env.LOG_REQUESTS) container.resolve(Logger).info({ method, path, statusCode, durationMs, traceId }, "request");
  },

  onError: (error, c) => {
    // HttpException diformat hono-forge sendiri
    if (error instanceof HttpException) return;
    container.resolve(Logger).error({ path: c.req.path, error: String(error) }, "route failed");
    return c.json({ status: "error", error: { code: "INTERNAL_SERVER_ERROR", message: "Terjadi kesalahan di server" } }, 500);
  },
});
