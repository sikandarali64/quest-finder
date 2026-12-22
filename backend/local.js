// Local MySQL only. Existing databases are checked without running schema or seed SQL.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, writeFile, rename, link, unlink } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { parse } from "dotenv";
import mysql from "mysql2/promise";

const existing = existsSync(".env");
const original = await readFile(existing ? ".env" : ".env.example", "utf8");
const config = parse(original);
let io, hide = false;
function requireInput() {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw Error("Use a private interactive terminal.");
  io ??= createInterface({
    input: process.stdin,
    output: new Writable({
      write(chunk, enc, done) {
        if (!hide) process.stdout.write(chunk);
        done();
      },
    }),
    terminal: true,
    historySize: 0,
  });
  return io;
}
async function secret(label) {
  const input = requireInput();
  process.stdout.write(label + " (hidden): ");
  hide = true;
  try {
    return await input.question("");
  } finally {
    hide = false;
    console.log();
  }
}

// Verify the values survive dotenv parsing before changing any file.
async function save(changes) {
  let text = original;
  for (const [key, value] of Object.entries(changes)) {
    const pattern = new RegExp("^" + key + "=.*$", "m");
    const line = key + "='" + value + "'";
    text = pattern.test(text) ? text.replace(pattern, () => line) : text + "\n" + line + "\n";
    if (/[\r\n]/.test(value) || parse(text)[key] !== value)
      throw Error("Cannot safely store " + key + " in .env.");
  }
  const temp = ".env." + randomBytes(12).toString("hex");
  await writeFile(temp, "", { flag: "wx", mode: 0o600 });
  try {
    if (process.platform === "win32") {
      const account = execFileSync("whoami.exe", { encoding: "utf8" }).trim();
      execFileSync("icacls.exe", [temp, "/inheritance:r", "/grant:r", account + ":F"]);
    }
    await writeFile(temp, text);
    if (existing) {
      if (await readFile(".env", "utf8") !== original)
        throw Error(".env changed during setup. Run again.");
      await rename(temp, ".env");
    } else {
      await link(temp, ".env"); // Fail if another process already created it.
    }
  } finally {
    if (existsSync(temp)) await unlink(temp);
  }
}

async function gmail() {
  if (!existing) throw Error("Connect the database first.");
  const email = (await requireInput().question("Gmail sender address: ")).trim();
  if (!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))
    throw Error("Enter a valid sender address.");
  const pass = (await secret("Gmail App Password")).replace(/\s/g, "");
  if (!/^[a-z0-9]{16}$/i.test(pass)) throw Error("Use a 16-character Gmail App Password.");
  await save({ SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587", SMTP_USER: email,
    MAIL_FROM: email, SMTP_PASS: pass, MAIL_MODE: "smtp" });
  console.log("Gmail saved. Restart the server to enable delivery.");
}

async function verify(c) {
  const [tables] = await c.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()");
  const schema = await readFile("database/schema.sql", "utf8");
  const names = new Set(tables.map(t => t.TABLE_NAME.toLowerCase()));
  const missing = [...schema.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/gi)]
    .map(m => m[1]).filter(name => !names.has(name));
  if (missing.length) throw Error("Missing QUEST tables: " + missing.join(", "));
  await c.query("SELECT id, kind, event_date, event_time, private_detail FROM reports LIMIT 0");
  for (const table of ["departments", "categories", "locations", "offices"]) {
    const [rows] = await c.query("SELECT id FROM " + table + (table === "offices" ? " WHERE active" : "") + " LIMIT 1");
    if (!rows.length) throw Error("No available entries in " + table + ".");
  }
}

async function local() {
  if (config.DB_NAME !== "quest_finder" || config.DB_HOST !== "127.0.0.1" ||
      config.NODE_ENV !== "development" || config.DB_SSL === "true")
    throw Error("This wizard only supports the local development database.");
  const admin = existing ? config.ADMIN_EMAIL :
    (await requireInput().question("Admin email [demo@quest.edu.pk]: ")).trim().toLowerCase() || "demo@quest.edu.pk";
  if (!/^[a-z0-9._+-]+@quest[.]edu[.]pk$/.test(admin))
    throw Error("Enter an @quest.edu.pk email.");
  const port = Number(existing ? config.DB_PORT :
    (await io.question("MySQL port [3306]: ")) || 3306);
  const connection = { host: "127.0.0.1", port, allowPublicKeyRetrieval: true };
  let user = config.DB_USER, password = config.DB_PASSWORD;
  const configured = existing && !!password;
  if (!configured) {
    console.log("Use an existing MySQL app account, or press Enter for root.");
    console.log("Root creates a new local app account. Its root password is never saved.");
    user = (await requireInput().question("MySQL username [root]: ")).trim() || "root";
    if (!/^[\w.-]{1,32}$/.test(user)) throw Error("Check the MySQL username.");
    password = await secret("MySQL password");
    if (!password && user !== "root") throw Error("A password is required.");
  }
  let reused = true;
  if (user === "root") {
    if (configured) throw Error("Use a dedicated app account in .env.");
    const root = await mysql.createConnection({ ...connection, user, password, multipleStatements: true });
    try {
      const [rows] = await root.query(
        "SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='quest_finder'",
      );
      reused = rows.length > 0;
      if (!reused) {
        if (existing) throw Error("quest_finder was not found. Check your MySQL port.");
        await root.query("CREATE DATABASE quest_finder CHARACTER SET utf8mb4");
      }
      await root.query("USE quest_finder");
      if (!reused) {
        for (const name of ["schema", "seed"])
          await root.query(await readFile("database/" + name + ".sql", "utf8"));
      }
      await verify(root);
      user = "quest_" + randomBytes(6).toString("hex");
      password = randomBytes(24).toString("hex") + "Aa1!";
      await root.query("CREATE USER ?@'localhost' IDENTIFIED BY ?", [user, password]);
      const [[{ literal }]] = await root.query("SELECT @@partial_revokes AS literal");
      const db = literal ? "quest_finder" : "quest\\_finder";
      await root.query("GRANT SELECT,INSERT,UPDATE,DELETE ON `" + db + "`.* TO ?@'localhost'", [user]);
    } finally {
      await root.end();
    }
  }
  const app = await mysql.createConnection({ ...connection, database: "quest_finder", user, password });
  try {
    await verify(app);
    if (!configured) {
      const changes = { DB_USER: user, DB_PASSWORD: password };
      if (!existing) Object.assign(changes, { DB_PORT: String(port), ADMIN_EMAIL: admin });
      if (reused) changes.RUN_MAINTENANCE = "false";
      await save(changes);
    }
    console.log("Connected to quest_finder. Tables and form choices verified.");
  } finally {
    await app.end();
  }
}

try {
  if (process.argv.includes("--gmail")) await gmail();
  else await local();
} catch (e) {
  // MySQL errors can include SQL text with a generated credential.
  console.error(e.code === "ER_ACCESS_DENIED_ERROR" ? "MySQL denied access. Check the login and try again." :
    e.code ? "Setup failed: " + e.code : e.message);
  process.exitCode = 1;
} finally {
  io?.close();
}
