import { randomUUID } from "node:crypto";
import multer from "multer";
import { check, sql, transaction } from "./db.js";
import { throttle } from "./limits.js";

// Keep multipart requests comfortably below Hobby's 4.5 MB request ceiling.
const partSize = 3 * 1024 * 1024;
const maxSize = 5 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const invalid = "Photo upload is incomplete or expired. Select the photos again.";

export const stageImage = [
  throttle("upload", {
    windowMs: 600000,
    limit: 32,
    keyGenerator: (req) => String(req.uid),
    message: { error: "Please wait before sending more photos." },
  }),
  multer({ limits: { files: 1, fileSize: partSize + 1, fields: 3, fieldSize: 64 } }).single("part"),
  async (req, res) => {
    const { scope, size, id } = req.body || {};
    const file = req.file;
    check(file?.size > 0 && file.size <= partSize, invalid);
    if (id !== undefined) {
      check(typeof id === "string" && uuid.test(id), invalid);
      // Append exactly once, even if a client retries the second part.
      const result = await sql(
        `UPDATE quest_uploads SET content=CONCAT(content,?)
         WHERE id=? AND user_id=? AND expires>NOW()
         AND OCTET_LENGTH(content)=? AND expected=?`,
        [file.buffer, id, req.uid, partSize, partSize + file.size],
      );
      check(result.affectedRows === 1, invalid);
      return res.json({ id });
    }
    const expected = Number(size);
    check(["listing", "proof"].includes(scope) &&
      ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype) &&
      Number.isInteger(expected) && expected <= maxSize &&
      file.size === Math.min(expected, partSize), invalid);
    const key = randomUUID();
    await transaction(async (q) => {
      // Serialize the outstanding upload quota for this account.
      await q("SELECT id FROM users WHERE id=? FOR UPDATE", [req.uid]);
      const [row] = await q(
        "SELECT COUNT(*) n FROM quest_uploads WHERE user_id=? AND expires>NOW()",
        [req.uid],
      );
      check(row.n < 8, "Too many unfinished photos. Try again in ten minutes.", 429);
      await q(
        `INSERT INTO quest_uploads(id,user_id,scope,mime,expected,content,expires)
         VALUES (?,?,?,?,?,?,NOW()+INTERVAL 10 MINUTE)`,
        [key, req.uid, scope, file.mimetype, expected, file.buffer],
      );
    });
    res.json({ id: key });
  },
];

// Consume only this account's complete uploads. Never accept a client-supplied
// Cloudinary asset, URL or storage path. saveMedia still decodes each image.
export async function takeImages(uid, ids) {
  check(Array.isArray(ids) && ids.length >= 1 && ids.length <= 4 &&
    new Set(ids).size === ids.length &&
    ids.every((id) => typeof id === "string" && uuid.test(id)), invalid);
  return transaction(async (q) => {
    const files = {};
    for (const id of ids) {
      const [row] = await q(
        `SELECT scope,mime,content FROM quest_uploads
         WHERE id=? AND user_id=? AND expires>NOW() AND OCTET_LENGTH(content)=expected FOR UPDATE`,
        [id, uid],
      );
      check(row, invalid);
      const group = files[row.scope] ??= [];
      check(group.length < (row.scope === "proof" ? 1 : 3), "Photo limit reached.");
      group.push({ fieldname: row.scope, mimetype: row.mime, buffer: row.content });
      await q("DELETE FROM quest_uploads WHERE id=? AND user_id=?", [id, uid]);
    }
    return files;
  });
}
