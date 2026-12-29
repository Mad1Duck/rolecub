/** Data contoh untuk melihat tampilan. Perusahaannya rekaan, dan hilang saat pengambilan pertama selesai. */
import { hariIni } from "@loker/core";
import { db } from "@app/infra/database/client";
import { hasil, lowongan } from "@app/infra/database/schema";

const mundur = (hari: number) => hariIni(new Date(Date.now() - hari * 86_400_000));
const CONTOH = [
  ["Contoh Satu", "Senior Product Designer", "Remote, Global", "uiux", "cocok", 3],
  ["Contoh Dua", "UX Designer", "Remote", "uiux", "cek", 12],
  ["Contoh Tiga", "Backend Engineer", "Remote - APAC", "engineer", "cocok", 1],
  ["Contoh Empat", "Full Stack Engineer", "Asia Pacific", "engineer", "cocok", 20],
] as const;

try {
  if (await db.$count(lowongan)) console.log("Sudah ada data, contoh tidak ditambahkan.");
  else {
    await db.transaction(async (tx) => {
      for (const [i, [perusahaan, judul, lokasi, pencarian, status, umur]] of CONTOH.entries()) {
        const [baru] = await tx
          .insert(lowongan)
          .values({ link: `https://example.com/lowongan/${i + 1}`, sistem: "contoh", perusahaan, judul, lokasi, bentuk: i % 2 ? null : "full-time", posting: mundur(umur), isi: "Ini data contoh, bukan lowongan sungguhan.", pertama: mundur(umur), terakhir: mundur(0) })
          .returning({ id: lowongan.id });
        await tx.insert(hasil).values({ lowonganId: baru!.id, pencarian, status });
      }
    });
    console.log(`${CONTOH.length} data contoh ditambahkan.`);
  }
} finally {
  await db.$client.end();
}
