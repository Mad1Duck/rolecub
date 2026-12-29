import type { Context } from "hono";
import { ApiDoc, ApiTags, Controller, Get, HttpException, Injectable, Post, Public, Singleton, Use, WebSocket } from "hono-forge";
import { listen } from "@app/infra/realtime";
import { sameOrigin } from "@app/shared/same-origin";
import { RadarService, SALURAN_RADAR } from "./radar.service";

const lewatRedis = <T>(kerja: Promise<T>) =>
  kerja.catch((error) => {
    if (error instanceof HttpException) throw error;
    throw HttpException.serviceUnavailable("Antrean tidak bisa dihubungi. Periksa Redis.");
  });

@ApiTags("Radar")
@Controller("/v1/radar")
@Use(sameOrigin)
@Injectable([RadarService])
@Singleton()
export class RadarController {
  constructor(private radar: RadarService) {}

  @Get("/")
  @Public()
  @ApiDoc({ summary: "Keadaan pengambilan lowongan" })
  status() {
    return lewatRedis(this.radar.status());
  }

  @Post("/")
  @Public()
  @ApiDoc({ summary: "Ambil lowongan sekarang" })
  async mulai(c: Context) {
    return c.json(await lewatRedis(this.radar.mulai()), 202);
  }

  @WebSocket("/ws")
  @Public()
  live() {
    return listen(SALURAN_RADAR);
  }
}
