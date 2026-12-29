import { websocket } from "hono/bun";
import { container } from "hono-forge";
import { createApp } from "./app";
import { env } from "./env";

const server = Bun.serve({ hostname: env.HOST, port: env.PORT, maxRequestBodySize: 8 * 1024 * 1024, fetch: (await createApp()).fetch, websocket });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    server.stop(true);
    await container.shutdown();
    process.exit(0);
  });
}

console.log(`API running at http://localhost:${env.PORT}`);
