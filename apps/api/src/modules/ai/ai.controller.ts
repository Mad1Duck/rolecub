import { CV_MAKS_MB, FAKTA_MAKS } from "@loker/core";
import type { Context } from "hono";
import { ApiDoc, ApiTags, Body, Controller, Delete, Get, Injectable, Post, Public, Put, Singleton, Use, ValidatedParam, WebSocket } from "hono-forge";
import { z } from "zod";
import { env } from "@app/env";
import { listen } from "@app/infra/realtime";
import { sameOrigin } from "@app/shared/same-origin";
import { AiService, SALURAN_AI } from "./ai.service";

const cvSchema = z.object({
  nama: z.string().trim().min(1).max(200),
  berkas: z
    .string()
    .max(Math.ceil((CV_MAKS_MB * 1024 * 1024 * 4) / 3) + 4, `CV paling besar ${CV_MAKS_MB} MB`)
    .refine((b) => b.startsWith("JVBERi0") && /^[A-Za-z0-9+/]+=*$/.test(b), "CV harus berupa PDF"),
});
const faktaSchema = z.object({ fakta: z.string().trim().max(FAKTA_MAKS) });
const nilaiSchema = z.object({ lowongan: z.array(z.uuid()).min(1).max(500) });
const drafSchema = z.object({ surat: z.string().max(20_000), isi: z.array(z.string().max(10_000)).max(200) });

@ApiTags("AI")
@Controller("/v1/ai")
@Use(sameOrigin)
@Injectable([AiService])
@Singleton()
export class AiController {
  constructor(private ai: AiService) {}

  @Get("/")
  @Public()
  @ApiDoc({ summary: "CV yang tersimpan dan pekerjaan AI yang berjalan" })
  status() {
    return this.ai.status();
  }

  @Put("/cv")
  @Public()
  @ApiDoc({ summary: "Simpan CV (PDF dalam base64)" })
  async simpanCv(c: Context) {
    return this.ai.simpanCv(await Body(c, cvSchema));
  }

  @Put("/fakta")
  @Public()
  @ApiDoc({ summary: "Simpan info tambahan yang tidak ada di CV" })
  async simpanFakta(c: Context) {
    return this.ai.simpanFakta((await Body(c, faktaSchema)).fakta);
  }

  @Delete("/cv")
  @Public()
  @ApiDoc({ summary: "Hapus CV" })
  async hapusCv() {
    return this.ai.hapusCv();
  }

  @Post("/nilai")
  @Public()
  @ApiDoc({ summary: "Nilai kecocokan beberapa lowongan dengan CV" })
  async nilai(c: Context) {
    return c.json(await this.ai.nilai((await Body(c, nilaiSchema)).lowongan), 202);
  }

  @Get("/draf/:id")
  @Public()
  @ApiDoc({ summary: "Bahan lamaran untuk satu lowongan" })
  async draf(c: Context) {
    return c.json({ draf: await this.ai.draf(await ValidatedParam(c, "id", z.uuid())) });
  }

  @Post("/draf/:id")
  @Public()
  @ApiDoc({ summary: "Susun bahan lamaran" })
  async mintaDraf(c: Context) {
    return c.json(await this.ai.mintaDraf(await ValidatedParam(c, "id", z.uuid())), 202);
  }

  @Put("/draf/:id")
  @Public()
  @ApiDoc({ summary: "Simpan suntingan bahan lamaran" })
  async ubahDraf(c: Context) {
    await this.ai.ubahDraf(await ValidatedParam(c, "id", z.uuid()), await Body(c, drafSchema));
  }

  @WebSocket("/ws")
  @Public()
  live() {
    return listen(`${SALURAN_AI}-${env.AI_RUANG}`);
  }
}
