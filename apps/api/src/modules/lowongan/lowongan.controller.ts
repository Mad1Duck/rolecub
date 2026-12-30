import type { Pengguna } from "@rolecub/core";
import type { Context } from "hono";
import { ApiDoc, ApiTags, Body, Controller, Get, Injectable, Param, Post, RequireAuth, Singleton, Use, User } from "hono-forge";
import { z } from "zod";
import { sameOrigin } from "@app/shared/same-origin";
import { LowonganService } from "./lowongan.service";

const isiSchema = z.object({ id: z.array(z.string()).min(1).max(100) });

@ApiTags("Lowongan")
@Controller("/v1/lowongan")
@Use(sameOrigin)
@Injectable([LowonganService])
@Singleton()
export class LowonganController {
  constructor(private lowongan: LowonganService) {}

  @Get("/")
  @RequireAuth()
  @ApiDoc({ summary: "Yang cocok dengan kriteria pengguna dan yang dilacaknya, terbaru dulu" })
  daftar(c: Context) {
    return this.lowongan.daftar(User<Pengguna>(c).id);
  }

  @Post("/isi")
  @RequireAuth()
  @ApiDoc({ summary: "Isi beberapa lowongan sekaligus, untuk aplikasi desktop" })
  async isi(c: Context) {
    return this.lowongan.isi((await Body(c, isiSchema)).id);
  }

  @Get("/:id")
  @RequireAuth()
  @ApiDoc({ summary: "Satu lowongan beserta isinya" })
  detail(c: Context) {
    return this.lowongan.detail(User<Pengguna>(c).id, Param(c, "id"));
  }
}
