import { TAHAP } from "@loker/core";
import type { Context } from "hono";
import { ApiDoc, ApiTags, Body, Controller, Delete, Injectable, Public, Put, Singleton, Use, ValidatedParam } from "hono-forge";
import { z } from "zod";
import { sameOrigin } from "@app/shared/same-origin";
import { LamaranService } from "./lamaran.service";

const isian = z.object({ tahap: z.enum(TAHAP), catatan: z.string().trim().max(5000).default("") });

@ApiTags("Lamaran")
@Controller("/v1/lamaran")
@Use(sameOrigin)
@Injectable([LamaranService])
@Singleton()
export class LamaranController {
  constructor(private lamaran: LamaranService) {}

  @Put("/:id")
  @Public()
  @ApiDoc({ summary: "Tetapkan tahap dan catatan lamaran" })
  async simpan(c: Context) {
    const id = await ValidatedParam(c, "id", z.uuid());
    return this.lamaran.simpan(id, await Body(c, isian));
  }

  @Delete("/:id")
  @Public()
  @ApiDoc({ summary: "Berhenti melacak lowongan ini" })
  async hapus(c: Context) {
    await this.lamaran.hapus(await ValidatedParam(c, "id", z.uuid()));
  }
}
