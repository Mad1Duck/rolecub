/** Mulai pengambilan sekarang, tanpa menunggu jadwal. */
import { container } from "hono-forge";
import { Realtime } from "@app/infra/realtime";
import { RadarService } from "@app/modules/radar/radar.service";

const radar = container.resolve(RadarService);
container.resolve(Realtime);
await container.boot();
await radar.antrean.waitUntilReady();
const kode = await radar.mulai().then(
  () => (console.log("Dimasukkan ke antrean."), 0),
  (error: Error) => (console.error(error.message), 1),
);
await container.shutdown();
process.exit(kode);
