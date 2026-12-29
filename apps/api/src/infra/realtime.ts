import { channels, Injectable, type OnDestroy, type OnInit, RedisChannelAdapter, Singleton, WsChannelClient } from "hono-forge";
import { Redis } from "ioredis";
import { env } from "@app/env";
import { Logger } from "./logger";

type Socket = ConstructorParameters<typeof WsChannelClient>[1];

/** Siaran lewat Redis, jadi sampai juga ke browser yang tersambung di proses lain. */
@Injectable([Logger])
@Singleton()
export class Realtime implements OnInit, OnDestroy {
  private clients: Redis[] = [];

  constructor(private logger: Logger) {}

  onInit() {
    this.clients = [new Redis(env.REDIS_URL), new Redis(env.REDIS_URL)];
    for (const client of this.clients) client.on("error", (error) => this.logger.error({ error: String(error) }, "redis"));
    channels.use(new RedisChannelAdapter(this.clients[0]!, this.clients[1]!));
  }

  onDestroy() {
    for (const client of this.clients) client.disconnect();
  }
}

/**
 * Satu pendengar tetap per saluran, supaya saluran tidak pernah kosong. Tanpa ini hono-forge mematikan prosesnya
 * kalau browser terakhir putus tepat saat yang baru sedang menyambung, misalnya ketika halaman dimuat ulang.
 */
const tetap = new Map<string, Promise<void>>();
function buka(channel: string) {
  let siap = tetap.get(channel);
  if (!siap) {
    siap = channels.subscribe(channel, { id: "tetap", isAlive: () => true, send: async () => {} } as never);
    tetap.set(channel, siap);
    siap.catch(() => tetap.delete(channel));
  }
  return siap;
}

/** Handler WebSocket satu arah untuk satu saluran. */
export function listen(channel: string) {
  const id = crypto.randomUUID();
  return {
    onOpen: async (_event: unknown, ws: Socket) => {
      try {
        await buka(channel);
        await channels.subscribe(channel, new WsChannelClient(id, ws));
      } catch {
        // Redis mati: browser menyambung ulang sendiri
        (ws as unknown as { close(): void }).close();
      }
    },
    onClose: () => channels.unsubscribe(channel, id),
  };
}
