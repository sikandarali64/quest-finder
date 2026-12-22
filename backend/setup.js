import { options } from "./db.js";
import mysql from "mysql2/promise";
import { readFile } from "node:fs/promises";
const c = await mysql.createConnection({
  ...options,
  multipleStatements: true,
});
try {
  for (const name of ["schema", "seed"])
    await c.query(await readFile("database/" + name + ".sql", "utf8"));
  console.log("Ready:", options.database);
} finally {
  await c.end();
}
