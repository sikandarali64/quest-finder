import multer from "multer";
import sharp from "sharp";
import { v2 as cloud } from "cloudinary";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile, unlink } from "node:fs/promises";
import { env, prod, check, sql, id, serverless } from "./db.js";
import { takeImages } from "./uploads.js";
const remote = env.MEDIA_MODE === "cloudinary";
if (prod && !remote) throw Error("Set MEDIA_MODE=cloudinary for production");
if (remote) {
  check(
    env.CLOUDINARY_CLOUD_NAME &&
      env.CLOUDINARY_API_KEY &&
      env.CLOUDINARY_API_SECRET,
    "Missing Cloudinary settings",
  );
  cloud.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}
const multipart = multer({
  limits: { files: 4, fileSize: 5 * 1024 * 1024 + 1, fields: 20, fieldSize: 5000 },
}).fields([
  { name: "listing", maxCount: 3 },
  { name: "proof", maxCount: 1 },
]);
export const upload = [multipart, async (req, res, next) => {
  if (req.body?.uploads !== undefined) {
    check(serverless && !Object.keys(req.files || {}).length, "Invalid upload.");
    req.files = await takeImages(req.uid, req.body.uploads);
  }
  next();
}];
export async function saveMedia(files, fn) {
  const saved = [];
  try {
    for (const f of Object.values(files || {}).flat()) {
      check(
        ["image/jpeg", "image/webp", "image/png"].includes(f.mimetype),
        "Choose JPG, WebP or PNG.",
      );
      let bytes;
      try {
        const img = sharp(f.buffer, { limitInputPixels: 24000000 });
        const meta = await img.metadata();
        if (!["jpeg", "png", "webp"].includes(meta.format) || meta.pages > 1)
          throw Error();
        bytes = await img
          .rotate()
          .resize(1400, 1400, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer();
      } catch {
        check(false, "Invalid image. Use a still photo under 24 megapixels.");
      }
      const key = randomUUID();
      if (remote)
        await new Promise((resolve, reject) =>
          cloud.uploader
            .upload_stream(
              { public_id: key, type: "authenticated", resource_type: "image", overwrite: false },
              (err) => (err ? reject(err) : resolve()),
            )
            .end(bytes),
        );
      else {
        await mkdir("private", { recursive: true });
        await writeFile("private/" + key, bytes);
      }
      saved.push([f.fieldname, key, remote ? "cloud" : "local"]);
    }
    return await fn(saved);
  } catch (e) {
    await Promise.allSettled(
      saved.map(([, k]) =>
        remote
          ? cloud.uploader.destroy(k, { type: "authenticated" })
          : unlink("private/" + k),
      ),
    );
    throw e;
  }
}
export async function media(r, res) {
  const [img] = await sql(
    `SELECT i.* FROM images i LEFT JOIN claims c ON c.id=i.claim_id JOIN reports a ON a.id=COALESCE(i.report_id,c.report_id)
 WHERE i.id=? AND ((i.scope='listing' AND a.hidden=0 AND (
   a.status='Active' OR (a.status IN ('Returned','Archived') AND EXISTS (
     SELECT 1 FROM claims own WHERE own.report_id=a.id AND own.user_id=? AND own.state <> 'Withdrawn'
   ))
 )) OR (i.report_id IS NOT NULL AND a.user_id=?) OR c.user_id=?)`,
    [id(r.params.id), r.uid, r.uid, r.uid],
  );
  check(img, "Image unavailable.", 404);
  if (img.storage === "local")
    return res.type("image/webp").send(await readFile("private/" + img.asset));
  const url = cloud.url(img.asset, {
    type: "authenticated",
    sign_url: true,
    secure: true,
    format: "webp",
  });
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  check(response.ok, "Image unavailable.", 502);
  res.type("image/webp").send(Buffer.from(await response.arrayBuffer()));
}
