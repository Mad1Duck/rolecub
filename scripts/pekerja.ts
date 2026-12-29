/** Perbarui container pekerja. Ditolak selagi pengambilan berjalan, kecuali dengan --paksa. */
import { $ } from "bun";

const menyala = (await $`docker compose ps -q --status running pekerja`.text()).trim();
if (menyala && !process.argv.includes("--paksa")) {
  const { exitCode, stderr } = await $`docker compose exec -T pekerja bun src/cli/sedang-mengambil.ts`.nothrow().quiet();
  if (exitCode) {
    console.error(exitCode === 1 && !stderr.length ? "Pengambilan sedang berjalan, jadi pekerja tidak diperbarui. Tunggu sampai selesai, atau tambahkan --paksa." : `Keadaan pekerja tidak bisa diperiksa:\n${stderr}`);
    process.exit(1);
  }
}
await $`docker compose up -d --build pekerja`;
