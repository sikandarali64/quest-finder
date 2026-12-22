import { Router } from "express";
import { check, departmentId, id, sql, str, transaction } from "./db.js";
import { match, quiet } from "./reports.js";

export const admin = Router();

// The session middleware loads these flags from MySQL on every request.
admin.use((r, res, next) => {
  check(r.user.admin === 1, "Administrator access required.", 403);
  next();
});

admin.get("/", async (r, res) => {
  const [users, reports, complaints, logs, offices] = await Promise.all([
    sql("SELECT id,full_name,email,role,verified,active,admin FROM users ORDER BY full_name,id"),
    sql("SELECT id,title,description,user_id,kind,status,hidden,created FROM reports ORDER BY id DESC"),
    sql(`SELECT a.id,a.user_id,a.report_id,a.conversation_id,a.reason,a.resolved,a.created,r.title
         FROM abuse_reports a JOIN reports r ON r.id=a.report_id
         ORDER BY a.resolved,a.id DESC`),
    sql("SELECT id,user_id,event,created FROM activity_logs ORDER BY id DESC LIMIT 100"),
    sql("SELECT * FROM offices ORDER BY name"),
  ]);
  // Compute counts from the same rows displayed in the moderation lists.
  const groups = new Map();
  for (const { kind, status } of reports) {
    const key = kind + status;
    if (!groups.has(key)) groups.set(key, { kind, status, total: 0 });
    groups.get(key).total++;
  }
  const visible = reports.filter((a) => !a.hidden);
  const lost = visible.filter((a) => a.kind === "Lost");
  const recovered = lost.filter((a) => a.status === "Recovered").length;
  res.json({
    users, reports, complaints, logs, offices,
    stats: [...groups.values()],
    summary: {
      activeUsers: users.filter((u) => u.active).length,
      activeReports: visible.filter((a) => a.status === "Active").length,
      hiddenReports: reports.length - visible.length,
      activeOffices: offices.filter((o) => o.active).length,
      openComplaints: complaints.filter((a) => !a.resolved).length,
    },
    recovery: {
      lost: lost.length,
      recovered,
      percent: lost.length ? Math.round(1000 * recovered / lost.length) / 10 : null,
      returned: visible.filter((a) => a.kind === "Found" && a.status === "Returned").length,
    },
  });
});

function checkbox(value) {
  if (value === undefined || value === false || value === 0) return 0;
  check(value === true || value === 1 || value === "on", "Invalid checkbox value.");
  return 1;
}

async function saveOffice(q, b, key) {
  const active = checkbox(b.active), sample = checkbox(b.sample);
  const values = [
    str(b.name, 120, 2),
    b.department_id ? await departmentId(b.department_id, q) : null,
    str(b.building, 120),
    str(b.contact, 90),
    str(b.hours, 100),
    str(b.instructions, 350),
    active, sample,
  ];
  if (!sample)
    check(values[2] && values[3] && values[4], "Confirm building, office contact and hours first.");
  try {
    if (key) {
      const [office] = await q("SELECT active FROM offices WHERE id=? FOR UPDATE", [key]);
      check(office, "Office not found.", 404);
      await q(
        "UPDATE offices SET name=?,department_id=?,building=?,contact=?,hours=?,instructions=?,active=?,sample=? WHERE id=?",
        [...values, key],
      );
      const action = office.active === active ? "Updated" : active ? "Activated" : "Deactivated";
      return action + " office #" + key;
    }
    const row = await q(
      "INSERT INTO offices(name,department_id,building,contact,hours,instructions,active,sample) VALUES (?,?,?,?,?,?,?,?)",
      values,
    );
    return "Created office #" + row.insertId;
  } catch (e) {
    check(e.code !== "ER_DUP_ENTRY", "An office with this name already exists.", 409);
    throw e;
  }
}

// Earlier clients sent only an ID. New clients explicitly request the next state.
function nextState(value, current) {
  if (value === undefined) return Number(!current);
  check(typeof value === "boolean", "Invalid state.");
  check(Number(value) !== current, "Already changed. Refresh and try again.", 409);
  return Number(value);
}

async function applyAction(q, b, uid) {
  if (b.action === "office")
    return { event: await saveOffice(q, b, b.id == null ? null : id(b.id)) };
  const key = id(b.id);
  if (b.action === "user") {
    const [target] = await q("SELECT admin,active FROM users WHERE id=? FOR UPDATE", [key]);
    check(target, "User not found.", 404);
    check(key !== uid && !target.admin, "Administrator accounts are protected.", 403);
    const active = nextState(b.active, target.active);
    await q("UPDATE users SET active=? WHERE id=?", [active, key]);
    if (!active) await q("DELETE FROM sessions WHERE user_id=?", [key]);
    return {
      event: (active ? "Activated" : "Suspended") + " user #" + key,
      suspended: !active && key,
    };
  }
  if (b.action === "report") {
    const [report] = await q("SELECT hidden FROM reports WHERE id=? FOR UPDATE", [key]);
    check(report, "Report not found.", 404);
    const hidden = nextState(b.hidden, report.hidden);
    await q("UPDATE reports SET hidden=? WHERE id=?", [hidden, key]);
    return {
      event: (hidden ? "Hid" : "Restored") + " report #" + key,
      restored: !hidden && key,
    };
  }
  if (b.action === "resolve") {
    const [complaint] = await q("SELECT resolved FROM abuse_reports WHERE id=? FOR UPDATE", [key]);
    check(complaint, "Complaint not found.", 404);
    check(!complaint.resolved, "Complaint already resolved.", 409);
    await q("UPDATE abuse_reports SET resolved=1 WHERE id=?", [key]);
    return { event: "Resolved complaint #" + key };
  }
  check(false, "Unknown admin action.");
}

admin.post("/", async (r, res) => {
  check(r.body?.action, "Choose an admin action.");
  const result = await transaction(async (q) => {
    const action = await applyAction(q, r.body, r.uid);
    await q("INSERT INTO activity_logs(user_id,event) VALUES (?,?)", [r.uid, action.event]);
    return action;
  });
  if (result.suspended) r.app.locals.disconnectUser(result.suspended);
  if (result.restored) await quiet(match(result.restored));
  res.json({ ok: true });
});
