/** OAuth Google, alur authorization code. */
import { env } from "@app/env";

/** `email` null = tidak ada atau belum dipastikan Google. */
export type Profil = { sub: string; nama: string; email: string | null };

export const googleAktif = () => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
/** Login tanpa Google untuk mencoba di laptop. Tidak pernah ada di production. */
export const ujiAktif = () => env.NODE_ENV !== "production" && !googleAktif();

export const alamatGoogle = (redirectUri: string, state: string) =>
  `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri, response_type: "code", scope: "openid profile email", state, prompt: "select_account" })}`;

/** null bila Google menolak kodenya atau jawabannya bukan untuk aplikasi ini. */
export async function profilGoogle(code: string, redirectUri: string): Promise<Profil | null> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri, grant_type: "authorization_code" }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  const token = (await response?.json().catch(() => null)) as { id_token?: string } | null;
  if (!response?.ok || !token?.id_token) return null;
  // diterima langsung dari Google lewat TLS, jadi tanda tangannya tidak perlu diperiksa ulang
  const klaim = JSON.parse(Buffer.from(token.id_token.split(".")[1]!, "base64url").toString()) as { iss: string; aud: string; exp: number; sub: string; name?: string; email?: string; email_verified?: boolean };
  const sah = klaim.aud === env.GOOGLE_CLIENT_ID && /^(https:\/\/)?accounts\.google\.com$/.test(klaim.iss) && klaim.exp * 1000 > Date.now();
  return sah ? { sub: klaim.sub, nama: klaim.name?.trim().slice(0, 60) || "Pengguna", email: (klaim.email_verified === true && klaim.email?.toLowerCase()) || null } : null;
}
