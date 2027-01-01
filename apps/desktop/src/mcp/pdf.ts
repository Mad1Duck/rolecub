/** Teks mentah dari PDF, tanpa memanggil Claude. Kosong kalau PDF-nya berupa gambar. */
export async function teksPdf(berkas: Uint8Array): Promise<string> {
  // pustakanya besar, jadi baru dimuat saat diperlukan
  const { extractText } = await import("unpdf");
  const { text } = await extractText(new Uint8Array(berkas), { mergePages: false });
  return text.join("\n\n").trim();
}
