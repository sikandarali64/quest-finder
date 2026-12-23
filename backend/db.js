import "dotenv/config";
import mysql from "mysql2/promise";
import { attachDatabasePool } from "@vercel/functions";
export const env = process.env,
  vercel = env.VERCEL === "1" && env.VERCEL_ENV !== "development",
  serverless = vercel || env.QUEST_SERVERLESS === "true",
  prod = vercel || env.NODE_ENV === "production";
if (prod && serverless && (env.DB_SSL !== "true" || !env.DB_HOST || !env.DB_USER ||
    !env.DB_NAME || !env.DB_PASSWORD || !env.DB_PORT))
  throw Error("Configure the TiDB connection and enable DB_SSL.");
export const options = {
  allowPublicKeyRetrieval:
    !prod && (env.DB_HOST || "127.0.0.1") === "127.0.0.1",
  host: env.DB_HOST || "127.0.0.1",
  port: Number(env.DB_PORT || 3306),
  user: env.DB_USER || "quest_app",
  password: env.DB_PASSWORD,
  database: env.DB_NAME || "quest_finder",
  dateStrings: true,
  charset: "utf8mb4",
  ssl: env.DB_SSL === "true" ? { rejectUnauthorized: true, verifyIdentity: true } : undefined,
};
const limit = Number(env.DB_POOL_LIMIT || (serverless ? 3 : 10));
if (!Number.isInteger(limit) || limit < 1 || limit > 100)
  throw Error("Invalid DB_POOL_LIMIT.");
export const db = mysql.createPool({
  ...options,
  connectionLimit: limit,
  ...(serverless && {
    maxIdle: Math.min(1, limit - 1),
    idleTimeout: 5000,
    connectTimeout: 10000,
    queueLimit: 100,
  }),
});
// mysql2/promise wraps the pool that actually emits release events.
if (vercel) {
  // The Vercel helper reads connectionConfig first. Allow for mysql2's 1s idle sweep.
  db.pool.config.connectionConfig.idleTimeout = db.pool.config.idleTimeout + 1000;
  attachDatabasePool(db.pool);
}
export const sql = async (s, args = [], c = db) =>
  (await c.execute(s, args))[0];
export async function transaction(fn) {
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    const data = await fn((s, a) => sql(s, a, c));
    await c.commit();
    return data;
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
export function check(ok, msg = "Invalid request", status = 400) {
  if (!ok) throw Object.assign(new Error(msg), { status, public: true });
}
export function str(s, n = 100, min = 0) {
  s = typeof s === "string" ? s.trim() : "";
  check(s.length >= min && s.length <= n, "Check required fields and lengths.");
  return s;
}
export function id(v) {
  check(Number.isSafeInteger(+v) && +v > 0, "Invalid record.");
  return +v;
}
export async function departmentId(value, query = sql) {
  const key = id(value);
  const [dept] = await query("SELECT id FROM departments WHERE id=?", [key]);
  check(dept, "Select an existing department.");
  return key;
}
export const log = (uid, event) =>
  sql("INSERT INTO activity_logs(user_id,event) VALUES (?,?)", [uid, event]);
