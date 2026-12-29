/** Proses terpisah dari API, supaya memperbarui API atau web tidak menghentikan pengambilan yang sedang berjalan. */
import { container } from "hono-forge";
import { DatabaseLifecycle } from "./infra/database/client";
import { Realtime } from "./infra/realtime";
import { RadarPekerja } from "./modules/radar/radar.pekerja";

for (const service of [DatabaseLifecycle, Realtime, RadarPekerja]) container.resolve<object>(service);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await container.resolve(RadarPekerja).onDestroy();
    await container.shutdown();
    process.exit(0);
  });
}

await container.boot();
console.log("Pekerja radar siap");
