/** Kode keluar 1 = ada pengambilan yang sedang berjalan. Dipakai scripts/pekerja.ts. */
import { container } from "hono-forge";
import { RadarService } from "@app/modules/radar/radar.service";

const radar = container.resolve(RadarService);
await radar.antrean.waitUntilReady();
const aktif = await radar.antrean.getActiveCount();
await radar.onDestroy();
process.exit(aktif ? 1 : 0);
