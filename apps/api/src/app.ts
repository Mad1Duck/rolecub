import "./config/forge.config";
import path from "node:path";
import { Hono } from "hono";
import { container, discoverControllers, HonoRouteBuilder, OpenAPIGenerator } from "hono-forge";
import { DatabaseLifecycle } from "./infra/database/client";
import { Realtime } from "./infra/realtime";
import { RateLimitStore } from "./infra/rate-limit.store";
import { RadarService } from "./modules/radar/radar.service";

export async function createApp() {
  // boot() hanya memanggil onInit pada singleton yang sudah dibuat
  for (const service of [DatabaseLifecycle, Realtime, RadarService, RateLimitStore]) container.resolve<object>(service);
  await container.boot();

  const app = new Hono();
  const controllers = await discoverControllers("modules/**/*.controller.ts", { cwd: path.join(import.meta.dir) });
  for (const controller of controllers) app.route("/", HonoRouteBuilder.build(controller));
  OpenAPIGenerator.mount(app, OpenAPIGenerator.generate(controllers, { info: { title: "Loker Radar API", version: "1.0.0" } }));

  app.notFound((c) => c.json({ status: "error", error: { code: "NOT_FOUND", message: "Alamat tidak ditemukan" } }, 404));
  return app;
}
