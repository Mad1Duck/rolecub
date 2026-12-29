/** Semua sambungan hono-forge ke aplikasi ada di sini. Panggil sebelum HonoRouteBuilder.build(). */
import { upgradeWebSocket } from "hono/bun";
import { container, HonoRouteBuilder, HttpException } from "hono-forge";
import { env } from "@app/env";
import { Logger } from "@app/infra/logger";

HonoRouteBuilder.configure({
  webSocketUpgrader: upgradeWebSocket as never,
  exposeStack: "development",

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
