import type { MiddlewareHandler } from "hono";
import { HttpException } from "hono-forge";

/** Tolak aksi dan WebSocket dari situs lain: browser ikut mengirim cookie kita. */
export const sameOrigin: MiddlewareHandler = async (c, next) => {
  const origin = c.req.header("origin");
  if (c.req.method === "GET" && !c.req.header("upgrade")) return next();
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== c.req.header("host"))) throw HttpException.forbidden("Permintaan dari situs lain ditolak");
  await next();
};
