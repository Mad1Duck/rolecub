import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { KUKI_SESI } from "@app/modules/akun/akun.service";

/** Aplikasi desktop memakai header Authorization, web memakai kuki. */
export const tokenDari = (c: Context) => c.req.header("authorization")?.match(/^Bearer (\S+)$/)?.[1] ?? getCookie(c, KUKI_SESI);
