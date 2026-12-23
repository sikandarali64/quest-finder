import { Router } from "express";
import { sql, transaction, check, id, str, log, env, vercel, serverless } from "./db.js";
import { waitUntil } from "@vercel/functions";
import { mail } from "./auth.js";
import { media, upload, saveMedia } from "./media.js";
import { stageImage } from "./uploads.js";
export const reports = Router();
if (serverless) reports.post("/upload", ...stageImage);
export let signal = () => {};
export function setSignal(f) {
  signal = f;
}
async function storeNotice(query, uid, body, target) {
  await query("INSERT INTO notifications(user_id,body,target) VALUES(?,?,?)", [
    uid,
    body,
    target,
  ]);
}
export async function notify(uid, body, target) {
  await storeNotice(sql, uid, body, target);
  await deliver(uid, body, target);
}
async function deliver(uid, body, target) {
  signal(uid);
  const [u] = await sql("SELECT email FROM users WHERE id=? AND active", [uid]);
  if (u) {
    const sending = mail(
      u.email,
      "QUEST Finder · Update",
      body +
        "\nOpen QUEST Finder to view details. " +
        (env.APP_URL || "http://localhost:3000") +
        "/#" +
        target,
    ).catch(() => console.error("Alert delivery failed"));
    if (vercel) waitUntil(sending);
  }
}
export const quiet = (promise) =>
  promise.catch((e) =>
    console.error("Background task failed", e.code || e.name),
  );
const safe = (s, n, min = 0) => {
  s = str(s, n, min);
  check(
    !/(?:\d[ ()+.-]*){8,}|@|\b\d{2}[a-z]{2,6}[- ]?\d+\b/i.test(s),
    "Remove personal numbers, emails or IDs from the listing.",
  );
  return s;
};
export async function match(rid) {
  const [a] = await sql(
    "SELECT * FROM reports WHERE id=? AND status='Active' AND NOT hidden",
    [rid],
  );
  await sql("DELETE FROM matches WHERE lost_id=? OR found_id=?", [rid, rid]);
  if (!a) return;
  const others = await sql(
    "SELECT * FROM reports WHERE category_id=? AND kind<>? AND user_id<>? AND status='Active' AND NOT hidden AND ABS(DATEDIFF(event_date,?))<=30",
    [a.category_id, a.kind, a.user_id, a.event_date],
  );
  for (const b of others) {
    const [l, f] = a.kind === "Lost" ? [a, b] : [b, a];
    const days =
      (Date.parse(f.event_date) - Date.parse(l.event_date)) / 86400000;
    if (days < 0) continue;
    const words = (x) =>
      (x.title + " " + x.description).toLowerCase().match(/[a-z0-9]{4,}/g) ||
      [];
    const score =
      30 +
      20 * (a.location_id === b.location_id) +
      15 *
        Number(!!a.color && a.color.toLowerCase() === b.color.toLowerCase()) +
      15 * (days <= 3) +
      20 * words(a).some((w) => words(b).includes(w));
    if (score < 65) continue;
    await sql("INSERT IGNORE INTO matches VALUES (?,?,?)", [l.id, f.id, score]);
    const [old] = await sql(
      "SELECT id FROM notifications WHERE user_id=? AND target=? AND body LIKE 'Possible match%' LIMIT 1",
      [l.user_id, "item/" + f.id],
    );
    if (!old)
      await notify(
        l.user_id,
        "Possible match for lost report #" +
          l.id +
          ". Check details before claiming.",
        "item/" + f.id,
      );
  }
}
reports.get("/feed", async (r, res) => {
  const uid = r.uid;
  const [
    items,
    categories,
    locations,
    offices,
    alerts,
    chats,
    blocks,
    matches,
    claims,
  ] = await Promise.all([
    sql(
      `SELECT a.id,a.title,a.kind,a.category_id,a.color,a.location_id,a.event_date,a.event_time,a.description,a.status,a.hidden,a.user_id=? AS mine,
 IF(a.user_id=?,a.private_detail,NULL) private_detail,c.state AS claim,
 IF(a.user_id=? OR h.submitted_at IS NOT NULL,h.office_id,NULL) office_id,h.submitted_at,h.pickup,h.instructions,
 (SELECT JSON_ARRAYAGG(i.id) FROM images i WHERE i.report_id=a.id AND i.scope='listing') photos,
 (SELECT id FROM images i WHERE i.report_id=a.id AND i.scope='proof' AND a.user_id=? LIMIT 1) proof_image
 FROM reports a LEFT JOIN handovers h ON h.report_id=a.id LEFT JOIN claims c ON c.report_id=a.id AND c.user_id=?
 WHERE a.user_id=? OR (a.hidden=0 AND (
   a.status='Active' OR (a.status IN ('Returned','Archived') AND c.state<>'Withdrawn')
 ))
 ORDER BY a.created DESC,a.id DESC`,
      Array(6).fill(uid),
    ),
    sql("SELECT * FROM categories ORDER BY name"),
    sql("SELECT * FROM locations ORDER BY name"),
    sql("SELECT * FROM offices ORDER BY name"),
    sql(
      "SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100",
      [uid],
    ),
    sql(
      `SELECT v.id,v.report_id,a.title,(a.hidden OR a.status<>'Active') AS read_only,
         IF(v.visitor_id=?,a.user_id,v.visitor_id) peer,MAX(m.id) last_id,COUNT(*) message_count
       FROM conversations v JOIN reports a ON a.id=v.report_id JOIN messages m ON m.conversation_id=v.id
       WHERE v.visitor_id=? OR a.user_id=?
       GROUP BY v.id,v.report_id,a.title,a.hidden,a.status,v.visitor_id,a.user_id
       ORDER BY MAX(m.created) DESC,last_id DESC`,
      [uid, uid, uid],
    ),
    sql("SELECT blocked_id FROM blocks WHERE user_id=?", [uid]),
    sql(
      "SELECT m.* FROM matches m JOIN reports a ON a.id=m.lost_id JOIN reports b ON b.id=m.found_id WHERE a.user_id=? AND a.status='Active' AND b.status='Active' AND NOT a.hidden AND NOT b.hidden ORDER BY score DESC",
      [uid],
    ),
    sql(
      "SELECT c.*, (SELECT id FROM images WHERE claim_id=c.id LIMIT 1) photo FROM claims c WHERE c.user_id=?",
      [uid],
    ),
  ]);
  res.json({
    items,
    categories,
    locations,
    offices,
    alerts,
    chats,
    blocks,
    matches,
    claims,
  });
});
reports.get("/image/:id", media);
function validDate(value) {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
reports.post("/report", upload, async (r, res) => {
  const b = r.body,
    uid = r.uid,
    found = b.kind === "Found",
    rid = b.id ? id(b.id) : null;
  check(found || b.kind === "Lost");
  const category = id(b.category_id);
  const [cat] = await sql("SELECT * FROM categories WHERE id=?", [category]);
  check(cat, "Choose a category.");
  if (["Student ID", "Bank card", "Keys"].includes(cat.name))
    check(!r.files?.listing, "No listing photos for cards or keys.");
  check(
    validDate(b.event_date) &&
      b.event_date <=
        new Date(Date.now() + 18000000).toISOString().slice(0, 10) &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(b.event_time),
    "Check the date and time.",
  );
  const vals = [
    safe(b.title, 80, 2),
    category,
    safe(b.color, 40),
    id(b.location_id),
    b.event_date,
    b.event_time,
    safe(b.description, 600, 3),
    str(b.private_detail, 500, found ? 0 : 2),
  ];
  const office = found ? id(b.office_id) : null;
  const received = found && b.received === "yes";
  const pickup = received ? safe(b.pickup, 100) : "";
  const instructions = received ? safe(b.instructions, 350) : "";
  check(!received || instructions, "Enter collection instructions.");
  const report = await saveMedia(r.files, (images) =>
    transaction(async (q) => {
      let key = rid;
      let keepOffice = false;
      if (key) {
        const [prev] = await q(
          "SELECT a.*,h.office_id,h.submitted_at FROM reports a LEFT JOIN handovers h ON h.report_id=a.id WHERE a.id=? FOR UPDATE",
          [key],
        );
        check(
          prev?.user_id === uid &&
            prev.kind === b.kind &&
            prev.status === "Active" &&
            !prev.hidden,
          "You cannot edit this report.",
          403,
        );
        check(
          !prev.submitted_at || (prev.office_id === office && received),
          "The recorded handover cannot be undone or moved.",
        );
        // Retain historical offices. First-time drop-offs still require an active desk.
        keepOffice = prev.office_id === office && (!received || !!prev.submitted_at);
        check(
          prev.category_id === category ||
            !(
              await q(
                "SELECT id FROM images WHERE report_id=? AND scope='listing'",
                [key],
              )
            ).length,
          "A listing with photos must keep its category.",
        );
      }
      if (found && !keepOffice) {
        const [active] = await q("SELECT id FROM offices WHERE active AND id=? FOR UPDATE", [office]);
        check(active, "Select an active office.");
      }
      if (key)
        await q(
          "UPDATE reports SET title=?,category_id=?,color=?,location_id=?,event_date=?,event_time=?,description=?,private_detail=? WHERE id=?",
          [...vals, key],
        );
      else
        key = (
          await q(
            "INSERT INTO reports(title,category_id,color,location_id,event_date,event_time,description,private_detail,user_id,kind) VALUES (?,?,?,?,?,?,?,?,?,?)",
            [...vals, uid, b.kind],
          )
        ).insertId;
      if (found)
        await q(
          `INSERT INTO handovers(report_id,office_id,submitted_at,pickup,instructions) VALUES (?,?,IF(?,NOW(),NULL),?,?) ON DUPLICATE KEY UPDATE office_id=VALUES(office_id),submitted_at=COALESCE(submitted_at,VALUES(submitted_at)),pickup=VALUES(pickup),instructions=VALUES(instructions)`,
          [key, office, received, pickup, instructions],
        );
      for (const [scope, asset, storage] of images) {
        const [row] = await q(
          "SELECT COUNT(*) n FROM images WHERE report_id=? AND scope=?",
          [key, scope],
        );
        check(row.n < (scope === "listing" ? 3 : 1), "Photo limit reached.");
        await q(
          "INSERT INTO images(report_id,scope,asset,storage) VALUES(?,?,?,?)",
          [key, scope, asset, storage],
        );
      }
      return key;
    }),
  );
  await log(uid, (rid ? "Edited" : "Created") + " report #" + report);
  await match(report).catch((e) => console.error("Match failed", e.code));
  res.json({ id: report });
});
reports.post("/report/:id/status", async (r, res) => {
  const key = id(r.params.id),
    action = r.body.status;
  const [a] = await sql("SELECT * FROM reports WHERE id=? AND user_id=?", [
    key,
    r.uid,
  ]);
  check(a && !a.hidden, "Only the report creator may change this report.", 403);
  check(
    a.status === "Archived"
      ? action === "Active"
      : a.status === "Active" &&
          ["Archived", a.kind === "Lost" ? "Recovered" : "Returned"].includes(
            action,
          ),
    "Invalid status change.",
  );
  const result = await sql(
    "UPDATE reports SET status=?,active_since=IF(?='Active',NOW(),active_since),closed_at=IF(?='Active',NULL,NOW()),reminded=0 WHERE id=? AND status=?",
    [action, action, action, key, a.status],
  );
  check(result.affectedRows, "Refresh and try again.", 409);
  await log(r.uid, action + " report #" + key);
  if (action === "Active") await match(key);
  res.json({ ok: true });
});
reports.post("/report/:id/claim", upload, async (r, res) => {
  const key = id(r.params.id),
    state = r.body.state;
  const [a] = await sql(
    "SELECT a.*,h.submitted_at FROM reports a JOIN handovers h ON h.report_id=a.id WHERE a.id=? AND a.status='Active' AND NOT hidden",
    [key],
  );
  check(
    a && a.user_id !== r.uid && a.submitted_at,
    "This item cannot be claimed yet.",
    403,
  );
  check(!r.files?.listing);
  if (state === "Requested") {
    const proof = str(r.body.proof_text, 500, 3);
    await saveMedia(r.files, (images) =>
      transaction(async (q) => {
        await q(
          "INSERT INTO claims(report_id,user_id,proof) VALUES(?,?,?) ON DUPLICATE KEY UPDATE proof=VALUES(proof),state='Requested'",
          [key, r.uid, proof],
        );
        const [c] = await q(
          "SELECT id FROM claims WHERE report_id=? AND user_id=?",
          [key, r.uid],
        );
        for (const [scope, asset, storage] of images) {
          check(
            !(await q("SELECT id FROM images WHERE claim_id=?", [c.id])).length,
            "Proof image already saved.",
          );
          await q(
            "INSERT INTO images(claim_id,scope,asset,storage) VALUES(?,?,?,?)",
            [c.id, scope, asset, storage],
          );
        }
      }),
    );
  } else {
    check(["Collected", "Withdrawn", "Unavailable"].includes(state));
    const result = await sql(
      "UPDATE claims SET state=? WHERE report_id=? AND user_id=? AND state='Requested'",
      [state, key, r.uid],
    );
    check(result.affectedRows, "Create a claim first.");
  }
  if (state !== "Withdrawn")
    await quiet(
      notify(
        a.user_id,
        "Claim update for found report #" + key + " · " + state + ".",
        "item/" + key,
      ),
    );
  res.json({ ok: true });
});
export async function maintenance() {
  await sql("DELETE FROM email_otps WHERE expires<NOW()");
  await sql("DELETE FROM sessions WHERE expires<NOW()");
  const archive = Number(env.ARCHIVE_DAYS || 30);
  const reminder = Number(env.REMINDER_DAYS || 7);
  const rows = await sql(
    "SELECT id,user_id,reminded,TIMESTAMPDIFF(DAY,active_since,NOW()) age FROM reports WHERE status='Active' AND NOT hidden ORDER BY id",
  );
  for (const a of rows) {
    const closing = archive > 0 && a.age >= archive;
    if (!closing && !(reminder > 0 && a.age >= reminder && !a.reminded)) continue;
    const body = closing
      ? "Report archived due to age. You can reopen it."
      : "Is your report still active? Please check its status.";
    const target = "item/" + a.id;
    try {
      // Commit both changes together so a failed insert can retry next cycle.
      const changed = await transaction(async (q) => {
        const update = closing
          ? "UPDATE reports SET status='Archived',closed_at=NOW() WHERE id=? AND status='Active' AND NOT hidden AND TIMESTAMPDIFF(DAY,active_since,NOW())>=?"
          : "UPDATE reports SET reminded=1 WHERE id=? AND status='Active' AND NOT hidden AND NOT reminded AND TIMESTAMPDIFF(DAY,active_since,NOW())>=?";
        const result = await q(update, [a.id, closing ? archive : reminder]);
        if (!result.affectedRows) return false;
        await storeNotice(q, a.user_id, body, target);
        return true;
      });
      if (changed) await deliver(a.user_id, body, target);
    } catch (e) {
      console.error("Maintenance failed for report", a.id, e.code || e.name);
    }
  }
}
