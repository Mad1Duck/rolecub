import { type Pengguna, TAHAP } from "@rolecub/core";
import type { Context } from "hono";
import { ApiDoc, ApiTags, Body, Controller, Delete, Injectable, Param, Put, RequireAuth, Singleton, Use, User } from "hono-forge";
import { z } from "zod";
import { sameOrigin } from "@app/shared/same-origin";
import { LamaranService } from "./lamaran.service";

const isian = z.object({
  tahap: z.enum(TAHAP),
  catatan: z.string().trim().max(5000).default(""),
  /** Dari aplikasi desktop: tanggal melamar yang dicatat sebelum sempat tersambung. */
  dilamarPada: z.iso.date().nullish(),
});

@ApiTags("Lamaran")
@Controller("/v1/lamaran")
@Use(sameOrigin)
@Injectable([LamaranService])
@Singleton()
export class LamaranController {
  constructor(private lamaran: LamaranService) {}

  @Put("/:id")
  @RequireAuth()
  @ApiDoc({ summary: "Tetapkan tahap dan catatan lamaran" })
  async simpan(c: Context) {
    return this.lamaran.simpan(User<Pengguna>(c).id, Param(c, "id"), await Body(c, isian));
  }

  @Delete("/:id")
  @RequireAuth()
  @ApiDoc({ summary: "Berhenti melacak lowongan ini" })
  async hapus(c: Context) {
    await this.lamaran.hapus(User<Pengguna>(c).id, Param(c, "id"));
  }
}
