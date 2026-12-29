/** Baris pendek tanpa tanda akhir kalimat dianggap judul bagian. */
const judul = (blok: string) => blok.length <= 70 && !blok.includes("\n") && !/[.,;!]$/.test(blok);

/** Isi lowongan dari teks polos: judul bagian, poin (•), dan paragraf. */
export function Isi({ teks }: { teks: string }) {
  // kelompok baris yang sejenis; baris kosong memisahkan
  const blok: { poin: boolean; baris: string[] }[] = [];
  let putus = true;
  for (const baris of teks.split("\n")) {
    if (!baris.trim()) {
      putus = true;
      continue;
    }
    const poin = baris.startsWith("• ");
    const akhir = blok.at(-1);
    if (akhir && akhir.poin === poin && (poin || !putus)) akhir.baris.push(baris);
    else blok.push({ poin, baris: [baris] });
    putus = false;
  }
  return (
    <div className="max-w-[68ch] text-base leading-7 break-words">
      {blok.map(({ poin, baris }, i) => {
        if (poin)
          return (
            <ul key={i} className="mt-3 list-disc space-y-1.5 pl-5 marker:text-accent">
              {baris.map((b, j) => (
                <li key={j}>{b.slice(2)}</li>
              ))}
            </ul>
          );
        const isi = baris.join("\n");
        return judul(isi) ? (
          <h3 key={i} className="mt-8 text-[17px] font-bold first:mt-0">
            {isi}
          </h3>
        ) : (
          <p key={i} className="mt-3 whitespace-pre-line first:mt-0">
            {isi}
          </p>
        );
      })}
    </div>
  );
}
