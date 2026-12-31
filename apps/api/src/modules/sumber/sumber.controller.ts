import type { Pengguna } from "@rolecub/core";
import type { Context } from "hono";
import { ApiDoc, ApiTags, Body, Controller, Get, HttpException, Injectable, Post, RateLimit, RequireAuth, Singleton, Use, User } from "hono-forge";
import { z } from "zod";
import { sameOrigin } from "@app/shared/same-origin";
import { SumberService } from "./sumber.service";

const tambahSchema = z.object({ link: z.string().trim().min(1, "Tempel link halaman kariernya").max(500) });
const hapusSchema = z.object({ sistem: z.string().max(40), papan: z.string().max(100) });

function hanyaPengelola(c: Context) {
  if (!User<Pengguna>(c).pengelola) throw HttpException.forbidden("Hanya pengelola yang bisa mengatur sumber lowongan");
}

@ApiTags("Sumber")
@Controller("/v1/sumber")
@Use(sameOrigin)
@Injectable([SumberService])
@Singleton()
export class SumberController {
  constructor(private sumber: SumberService) {}

  @Get("/")
  @RequireAuth()
  @ApiDoc({ summary: "Perusahaan yang ditambahkan pengelola" })
  async daftar(c: Context) {
    hanyaPengelola(c);
    return { daftar: await this.sumber.daftar() };
  }

  @Post("/")
  @RequireAuth()
  @RateLimit({ max: 30, windowMs: 60_000, keyPrefix: "sumber:" })
  @ApiDoc({ summary: "Tambah perusahaan dari link halaman kariernya. Diambil mulai jadwal berikutnya" })
  async tambah(c: Context) {
    hanyaPengelola(c);
    return this.sumber.tambah((await Body(c, tambahSchema)).link);
  }

  @Post("/hapus")
  @RequireAuth()
  @ApiDoc({ summary: "Keluarkan perusahaan dari daftar" })
  async hapus(c: Context) {
    hanyaPengelola(c);
    const { sistem, papan } = await Body(c, hapusSchema);
    return this.sumber.hapus(sistem, papan);
  }
}
