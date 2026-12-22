import "dotenv/config";
import mysql from "mysql2/promise";
export const env = process.env,
  prod = env.NODE_ENV === "production";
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
  ssl: env.DB_SSL === "true" ? { rejectUnauthorized: true } : undefined,
};
export const db = mysql.createPool({ ...options, connectionLimit: 10 });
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
