import type { Pengguna } from "@rolecub/core";
import { type Kriteria, kriteriaSchema } from "@rolecub/core/kriteria";
import type { Context } from "hono";
import { ApiDoc, ApiTags, Body, Controller, Get, Injectable, Put, RequireAuth, Singleton, Use, User } from "hono-forge";
import { sameOrigin } from "@app/shared/same-origin";
import { KriteriaService } from "./kriteria.service";

@ApiTags("Kriteria")
@Controller("/v1/kriteria")
@Use(sameOrigin)
@Injectable([KriteriaService])
@Singleton()
export class KriteriaController {
  constructor(private kriteria: KriteriaService) {}

  @Get("/")
  @RequireAuth()
  @ApiDoc({ summary: "Kriteria pencarian pengguna; null = belum diisi" })
  async baca(c: Context) {
    return { kriteria: await this.kriteria.baca(User<Pengguna>(c).id) };
  }

  @Put("/")
  @RequireAuth()
  @ApiDoc({ summary: "Ganti kriteria pencarian" })
  async simpan(c: Context) {
    const kriteria: Kriteria = await Body(c, kriteriaSchema);
    await this.kriteria.simpan(User<Pengguna>(c).id, kriteria);
    return { kriteria };
  }
}
