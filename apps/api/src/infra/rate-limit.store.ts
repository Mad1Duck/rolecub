import { Injectable, type OnDestroy, type OnInit, Singleton } from "hono-forge";

/** Jendela tetap di memori. Untuk beberapa instance, ganti dengan hitungan di Redis. */
@Injectable()
@Singleton()
export class RateLimitStore implements OnInit, OnDestroy {
  private hits = new Map<string, { count: number; resetAt: number }>();
  private timer?: ReturnType<typeof setInterval>;

  onInit() {
    this.timer = setInterval(() => {
      const now = Date.now();
      for (const [key, value] of this.hits) if (value.resetAt <= now) this.hits.delete(key);
    }, 60_000);
  }

  onDestroy() {
    clearInterval(this.timer);
  }

  /** false bila jatah habis. */
  take(key: string, max: number, windowMs: number): boolean {
    const now = Date.now();
    const current = this.hits.get(key);
    if (!current || current.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    return ++current.count <= max;
  }
}
