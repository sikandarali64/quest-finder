import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { serverless, sql, transaction, vercel } from "./db.js";

// Only Vercel's managed ingress may supply this address. No blanket proxy trust.
export function vercelClient(req) {
  const ip = req.get("x-vercel-forwarded-for")?.trim();
  return isIP(ip) ? ipKeyGenerator(ip) : "unknown";
}

// One lock per scope and client. Use database time on all instances.
export function sharedStore(scope, windowMs) {
  const bucket = (key) => createHash("sha256").update(scope + ":" + key).digest("hex");
  return {
    prefix: scope + ":",
    async increment(key) {
      const hash = bucket(key);
      return transaction(async (q) => {
        await q(
          `INSERT INTO quest_rate_limits(bucket,hits,expires)
           VALUES (?,1,TIMESTAMPADD(MICROSECOND,?,NOW(3)))
           ON DUPLICATE KEY UPDATE hits=IF(expires<=NOW(3),1,hits+1),
           expires=IF(expires<=NOW(3),VALUES(expires),expires)`,
          [hash, windowMs * 1000],
        );
        const [row] = await q(
          "SELECT hits, TIMESTAMPDIFF(MICROSECOND,NOW(3),expires) remaining FROM quest_rate_limits WHERE bucket=? FOR UPDATE",
          [hash],
        );
        return { totalHits: row.hits, resetTime: new Date(Date.now() + row.remaining / 1000) };
      });
    },
    async decrement(key) {
      await sql("UPDATE quest_rate_limits SET hits=hits-1 WHERE bucket=? AND hits>0", [bucket(key)]);
    },
    async resetKey(key) {
      await sql("DELETE FROM quest_rate_limits WHERE bucket=?", [bucket(key)]);
    },
  };
}

export function throttle(scope, options) {
  return rateLimit({
    ...(serverless && { store: sharedStore(scope, options.windowMs) }),
    ...(vercel && { keyGenerator: vercelClient }),
    ...options,
  });
}
