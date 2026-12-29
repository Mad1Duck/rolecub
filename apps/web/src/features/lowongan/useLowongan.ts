import type { Lamaran, Lowongan, Tahap } from "@loker/core";
import { api } from "@loker/ui";
import { useCallback, useMemo, useRef, useState } from "react";
import { attempt, useLoad } from "@/useLoad";

export type Isian = { tahap: Tahap; catatan: string };
export type Simpan = (id: string, isi: Isian | null) => Promise<boolean>;

/** Semua lowongan beserta lamarannya. Perubahan lamaran langsung terlihat, lalu disimpan berurutan ke server. */
export function useLowongan(versi: number) {
  const { data, error, reload } = useLoad<Lowongan[]>("/lowongan?lingkup=semua", versi);
  const [lokal, setLokal] = useState<Record<string, Lamaran | null>>({});
  const antre = useRef(Promise.resolve(true));

  const baris = useMemo(() => data?.map((b) => (b.id in lokal ? { ...b, lamaran: lokal[b.id]! } : b)), [data, lokal]);

  const simpan = useCallback<Simpan>(
    (id, isi) => {
      setLokal((l) => ({ ...l, [id]: isi && { dilamarPada: l[id]?.dilamarPada ?? null, ...isi } }));
      antre.current = antre.current.then(async () => {
        const berhasil = await attempt(async () => {
          const jawaban = isi ? await api<Lamaran>(`/lamaran/${id}`, isi, "PUT") : await api(`/lamaran/${id}`, undefined, "DELETE").then(() => null);
          // yang diketik sesudah permintaan ini dikirim tidak ditimpa; hanya tanggalnya yang ditentukan server
          setLokal((l) => (l[id] && jawaban ? { ...l, [id]: { ...l[id], dilamarPada: jawaban.dilamarPada } } : l));
        });
        if (!berhasil) {
          setLokal(({ [id]: _, ...sisa }) => sisa);
          reload();
        }
        return berhasil;
      });
      return antre.current;
    },
    [reload],
  );
  return { baris, error, reload, simpan };
}
