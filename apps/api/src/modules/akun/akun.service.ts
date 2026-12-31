import { createHash, randomBytes } from "node:crypto";
import type { Pengguna } from "@rolecub/core";
import { and, eq, gt, lt } from "drizzle-orm";
import { HttpException, Injectable, Singleton } from "hono-forge";
import { DB, type Db } from "@app/config/tokens";
import { env } from "@app/env";
import { kodeMasuk, pengguna, sesi } from "@app/infra/database/schema";
import type { Profil } from "./google";

export const KUKI_SESI = "rolecub_sesi";
export const HARI_SESI = 90;
const HARI = 86_400_000;
/** Umur kode dari browser ke aplikasi desktop. */
const UMUR_KODE = 2 * 60_000;

const lalu = (ms: number) => new Date(Date.now() - ms);
const hash = (teks: string) => createHash("sha256").update(teks).digest("hex");
/** Dihitung tiap permintaan, supaya email yang dihapus dari ADMIN_EMAIL langsung kehilangan izinnya. */
const tampil = ({ id, nama, email }: { id: string; nama: string; email: string | null }): Pengguna => ({ id, nama, pengelola: !!email && env.ADMIN_EMAIL.includes(email) });
const acak = () => randomBytes(32).toString("base64url");

@Injectable([DB])
@Singleton()
export class AkunService {
  constructor(private db: Db) {}

  /** Akun untuk profil Google ini; dibuat kalau belum ada. */
  async masuk({ sub, nama, email: alamat }: Profil) {
    const email = alamat && env.ADMIN_EMAIL.includes(alamat) ? alamat : null;
    const [baris] = await this.db.insert(pengguna).values({ googleSub: sub, nama, email }).onConflictDoUpdate({ target: pengguna.googleSub, set: { nama, email } }).returning({ id: pengguna.id });
    return baris!.id;
  }

  async bukaSesi(penggunaId: string) {
    const token = acak();
    await this.db.insert(sesi).values({ tokenHash: hash(token), penggunaId });
    await this.db.delete(sesi).where(lt(sesi.dipakai, lalu(HARI_SESI * HARI)));
    return token;
  }

  async dariToken(token: string): Promise<Pengguna | null> {
    const milik = eq(sesi.tokenHash, hash(token));
    const [baris] = await this.db
      .select({ id: pengguna.id, nama: pengguna.nama, email: pengguna.email, dipakai: sesi.dipakai })
      .from(sesi)
      .innerJoin(pengguna, eq(pengguna.id, sesi.penggunaId))
      .where(and(milik, gt(sesi.dipakai, lalu(HARI_SESI * HARI))));
    if (!baris) return null;
    if (baris.dipakai < lalu(HARI)) await this.db.update(sesi).set({ dipakai: new Date() }).where(milik);
    return tampil(baris);
  }

  async buatKode(penggunaId: string, tantangan: string) {
    const kode = acak();
    await this.db.delete(kodeMasuk).where(lt(kodeMasuk.dibuat, lalu(UMUR_KODE)));
    await this.db.insert(kodeMasuk).values({ kodeHash: hash(kode), penggunaId, tantangan });
    return kode;
  }

  /** Kodenya hangus sekali dicoba, juga kalau rahasianya salah. */
  async tukar(kode: string, rahasia: string) {
    const [baris] = await this.db.delete(kodeMasuk).where(eq(kodeMasuk.kodeHash, hash(kode))).returning();
    if (!baris || baris.dibuat < lalu(UMUR_KODE) || baris.tantangan !== hash(rahasia)) throw HttpException.badRequest("Kode masuk tidak berlaku. Coba masuk lagi.");
    const [akun] = await this.db.select({ id: pengguna.id, nama: pengguna.nama, email: pengguna.email }).from(pengguna).where(eq(pengguna.id, baris.penggunaId));
    return { token: await this.bukaSesi(akun!.id), akun: tampil(akun!) };
  }

  keluar = (token: string) => this.db.delete(sesi).where(eq(sesi.tokenHash, hash(token)));

  /** Sesi, kriteria, dan lamarannya ikut terhapus. */
  hapus = (id: string) => this.db.delete(pengguna).where(eq(pengguna.id, id));
}
