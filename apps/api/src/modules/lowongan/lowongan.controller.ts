import type { Context } from "hono";
import { ApiDoc, ApiTags, Controller, Get, Injectable, Public, Singleton, ValidatedParam, ValidatedQuery } from "hono-forge";
import { z } from "zod";
import { cariSchema } from "./lowongan.schema";
import { LowonganService } from "./lowongan.service";

@ApiTags("Lowongan")
@Controller("/v1")
@Injectable([LowonganService])
@Singleton()
export class LowonganController {
  constructor(private lowongan: LowonganService) {}

  @Get("/lowongan")
  @Public()
  @ApiDoc({ summary: "Hasil saringan, terbaru dulu" })
  async daftar(c: Context) {
    return this.lowongan.daftar(await ValidatedQuery(c, cariSchema));
  }

  @Get("/lowongan/:id")
  @Public()
  @ApiDoc({ summary: "Satu lowongan beserta isinya" })
  async detail(c: Context) {
    return this.lowongan.detail(await ValidatedParam(c, "id", z.uuid()));
  }

  @Get("/ringkasan")
  @Public()
  @ApiDoc({ summary: "Jumlah lowongan dan lamaran" })
  ringkasan() {
    return this.lowongan.ringkasan();
  }
}
