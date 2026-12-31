import type { Pengguna } from "@rolecub/core";
import type { Context } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { ApiDoc, ApiTags, Body, Controller, Cookie, Delete, Get, Headers, HttpException, Injectable, Post, Public, RateLimit, RequireAuth, Singleton, Use, User, ValidatedQuery } from "hono-forge";
import { z } from "zod";
import { sameOrigin } from "@app/shared/same-origin";
import { tokenDari } from "@app/shared/token";
import { AkunService, HARI_SESI, KUKI_SESI } from "./akun.service";
import { alamatGoogle, googleAktif, type Profil, profilGoogle, ujiAktif } from "./google";

/** Aplikasi desktop menunggu balasan di port ini di laptop yang sama. Kosong = masuk lewat web. */
const tujuanSchema = z.object({
  port: z.coerce.number().int().min(1024).max(65535).optional(),
  /** sha256 (hex) dari rahasia aplikasi. */
  tantangan: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});
const tukarSchema = z.object({ kode: z.string().max(100), rahasia: z.string().max(100) });
const alurSchema = tujuanSchema.extend({ state: z.string() });
type Alur = z.infer<typeof alurSchema>;

const KUKI_ALUR = "rolecub_masuk";
const https = (c: Context) => Headers(c, "x-forwarded-proto") === "https";
const kuki = (c: Context, umur: number) => ({ httpOnly: true, sameSite: "Lax", secure: https(c), path: "/", maxAge: umur }) as const;
/** Google hanya menerima alamat yang terdaftar di Console, jadi Host palsu tidak bisa membelokkan. */
const redirectUri = (c: Context) => `${https(c) ? "https" : "http"}://${Headers(c, "host")}/api/v1/akun/google/callback`;

@ApiTags("Akun")
@Controller("/v1/akun")
@Use(sameOrigin)
@Injectable([AkunService])
@Singleton()
export class AkunController {
  constructor(private akun: AkunService) {}

  @Get("/masuk")
  @Public()
  @RateLimit({ max: 30, windowMs: 60_000, keyPrefix: "masuk:", message: "Terlalu banyak percobaan, tunggu sebentar" })
  @ApiDoc({ summary: "Mulai masuk dengan Google, dari web atau aplikasi desktop" })
  async masuk(c: Context) {
    const tujuan = await ValidatedQuery(c, tujuanSchema);
    if (!tujuan.port !== !tujuan.tantangan) throw HttpException.badRequest("port dan tantangan harus diisi dua-duanya");
    if (!googleAktif() && !ujiAktif()) throw HttpException.serviceUnavailable("Login Google belum diatur di server");
    const state = crypto.randomUUID();
    setCookie(c, KUKI_ALUR, JSON.stringify({ state, ...tujuan }), kuki(c, 600));
    return c.redirect(googleAktif() ? alamatGoogle(redirectUri(c), state) : "/api/v1/akun/uji");
  }

  /** Alur yang dimulai browser ini; kukinya hanya berlaku sekali. */
  private alur(c: Context): Alur | null {
    const isi = Cookie(c, KUKI_ALUR);
    deleteCookie(c, KUKI_ALUR, { path: "/" });
    try {
      return alurSchema.parse(JSON.parse(isi!));
    } catch {
      return null;
    }
  }

  private async selesai(c: Context, alur: Alur | null, profil: Profil | null) {
    const { port, tantangan } = alur ?? {};
    if (!profil) return c.redirect(port ? `http://127.0.0.1:${port}/?gagal=1` : "/?masuk=gagal");
    const id = await this.akun.masuk(profil);
    if (port && tantangan) return c.redirect(`http://127.0.0.1:${port}/?kode=${await this.akun.buatKode(id, tantangan)}`);
    setCookie(c, KUKI_SESI, await this.akun.bukaSesi(id), kuki(c, HARI_SESI * 86_400));
    return c.redirect("/");
  }

  @Get("/google/callback")
  @Public()
  @RateLimit({ max: 30, windowMs: 60_000, keyPrefix: "google:" })
  @ApiDoc({ summary: "Balasan dari Google" })
  async callback(c: Context) {
    const alur = this.alur(c);
    const code = c.req.query("code");
    // state harus sama dengan yang dibuat browser ini, supaya orang lain tidak bisa memasukkan kita ke akunnya
    const sah = googleAktif() && code && alur && c.req.query("state") === alur.state;
    return this.selesai(c, alur, sah ? await profilGoogle(code, redirectUri(c)) : null);
  }

  @Get("/uji")
  @Public()
  @ApiDoc({ summary: "Login uji, hanya saat development tanpa Google" })
  uji(c: Context) {
    if (!ujiAktif()) throw HttpException.notFound("Alamat tidak ditemukan");
    return c.html(`<!doctype html><html lang="id"><meta name="viewport" content="width=device-width"><title>Login uji</title>
<body style="font:16px system-ui;max-width:22rem;margin:15vh auto;padding:0 1rem"><h1 style="font-size:1.25rem">Login uji</h1>
<p>Login Google belum diatur, jadi isi nama apa saja. Nama yang sama membuka akun yang sama.</p>
<form method="post"><input name="nama" aria-label="Nama" required maxlength="60" autofocus style="font:inherit;padding:.5rem;width:100%;box-sizing:border-box"><button style="font:inherit;margin-top:.75rem;padding:.5rem 1rem">Masuk</button></form>`);
  }

  @Post("/uji")
  @Public()
  async masukUji(c: Context) {
    if (!ujiAktif()) throw HttpException.notFound("Alamat tidak ditemukan");
    const nama = String((await c.req.parseBody()).nama ?? "").trim().slice(0, 60);
    return this.selesai(c, this.alur(c), nama ? { sub: `uji:${nama.toLowerCase()}`, nama, email: nama.toLowerCase() } : null);
  }

  @Post("/tukar")
  @Public()
  @RateLimit({ max: 30, windowMs: 60_000, keyPrefix: "tukar:" })
  @ApiDoc({ summary: "Aplikasi desktop menukar kode sekali pakai menjadi token" })
  async tukar(c: Context) {
    const { kode, rahasia } = await Body(c, tukarSchema);
    return this.akun.tukar(kode, rahasia);
  }

  @Get("/saya")
  @RequireAuth()
  @ApiDoc({ summary: "Pengguna yang sedang masuk" })
  saya(c: Context) {
    return User<Pengguna>(c);
  }

  @Delete("/sesi")
  @RequireAuth()
  @ApiDoc({ summary: "Keluar" })
  async keluar(c: Context) {
    await this.akun.keluar(tokenDari(c)!);
    deleteCookie(c, KUKI_SESI, { path: "/" });
  }

  @Delete("/saya")
  @RequireAuth()
  @ApiDoc({ summary: "Hapus akun beserta kriteria dan lamarannya" })
  async hapus(c: Context) {
    await this.akun.hapus(User<Pengguna>(c).id);
    deleteCookie(c, KUKI_SESI, { path: "/" });
  }
}
