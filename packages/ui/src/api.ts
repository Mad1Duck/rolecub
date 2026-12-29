export class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(path: string, body?: unknown, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" = "POST"): Promise<T> {
  const isi = body ? JSON.stringify(body) : undefined;
  const response = await fetch(`/api/v1${path}`, {
    method,
    // browser menolak keepalive untuk isi di atas 64 KB
    keepalive: method !== "GET" && (isi?.length ?? 0) < 15_000,
    headers: body ? { "content-type": "application/json" } : {},
    body: isi,
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new RequestError(json?.error?.details?.[0]?.message ?? json?.error?.message ?? "Server tidak bisa dihubungi", response.status);
  return json as T;
}
