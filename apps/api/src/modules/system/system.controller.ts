import { sql } from "drizzle-orm";
import { ApiDoc, ApiTags, Controller, Get, HttpException, Injectable, Public, Singleton, Timeout } from "hono-forge";
import { DB, type Db } from "@app/config/tokens";

@ApiTags("System")
@Controller("")
@Injectable([DB])
@Singleton()
export class SystemController {
  constructor(private db: Db) {}

  @Get("/health")
  @Public()
  health() {
    return { ok: true };
  }

  @Get("/ready")
  @Public()
  @ApiDoc({ summary: "Siap menerima permintaan" })
  @Timeout(3000)
  async ready() {
    await this.db.execute(sql`select 1`).catch(() => {
      throw HttpException.serviceUnavailable("Database tidak bisa dihubungi");
    });
    return { db: true };
  }
}
