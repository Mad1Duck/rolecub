import type { db } from "@app/infra/database/client";

export const DB = Symbol("db");
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
