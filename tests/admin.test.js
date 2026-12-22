import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import argon from "argon2";
import request from "supertest";
import { app } from "../backend/server.js";
import { db, sql, env, options } from "../backend/db.js";

assert(
  options.database.endsWith("_test") && env.NODE_ENV !== "production" &&
    env.MAIL_MODE === "console" && env.MEDIA_MODE === "local",
  "Use a separate *_test database and local mail/media.",
);
after(() => db.end());

const post = (client, body, path = "admin") =>
  client.post("/api/" + path).set("X-Quest", "1").send(body);
const read = async (client) => (await client.get("/api/admin").expect(200)).body;
const suffix = randomUUID().slice(0, 8);
async function newAccount(name, admin) {
  const client = request.agent(app);
  const email = name + suffix + "@quest.edu.pk";
  const password = randomUUID();
  const { insertId: id } = await sql(
    "INSERT INTO users(email,full_name,role,department_id,phone,password_hash,verified,admin) VALUES(?,?,'Staff',1,'03000000000',?,1,?)",
    [email, name, await argon.hash(password), admin],
  );
  const login = () => post(client, { email, password }, "auth/login");
  await login().expect(200);
  return { client, id, login };
}

test("Only current admins may read and change the panel", async () => {
  const guest = request.agent(app);
  await guest.get("/api/admin").expect(401);
  await post(guest, { action: "office" }).expect(401);
  const admin = await newAccount("Moderator", 1);
  const peer = await newAccount("Peer", 1);
  const member = await newAccount("Member", 0);
  await member.client.get("/api/admin").expect(403);
  for (const action of ["user", "report", "resolve", "office"]) {
    await post(member.client, { action, id: member.id, admin: true }).expect(403);
  }
  const before = await read(admin.client);
  assert(before.users.every((u) => !("password_hash" in u) && !("phone" in u)));
  assert(before.reports.every((a) => !("private_detail" in a)));
  for (const id of [admin.id, peer.id]) {
    await post(admin.client, { action: "user", id, active: false }).expect(403);
  }
  await read(peer.client);
  await sql("UPDATE users SET admin=0 WHERE id=?", [peer.id]);
  await peer.client.get("/api/admin").expect(403);
  await post(peer.client, { action: "user", id: member.id }).expect(403);
  const user = { action: "user", id: member.id, active: false };
  await post(admin.client, user).expect(200);
  await member.client.get("/api/feed").expect(401);
  await member.login().expect(401);
  await post(admin.client, user).expect(409);
  await post(admin.client, { ...user, active: true }).expect(200);
  await member.login().expect(200);
  await member.client.get("/api/admin").expect(403);
  const after = await read(admin.client);
  assert.equal(after.summary.activeUsers, before.summary.activeUsers);
  assert.deepEqual(after.logs.filter((l) => l.user_id === admin.id).map((l) => l.event), [
    "Activated user #" + member.id, "Suspended user #" + member.id,
  ]);
});

test("Offices, moderation, complaints, counts, recovery and activity history", async () => {
  const { client: admin, id: uid } = await newAccount("OfficeAdmin", 1);
  const { client: member } = await newAccount("Reporter", 0);
  const before = await read(admin);
  const office = { action: "office", name: "Library " + suffix, active: true, sample: false };
  await post(admin, office).expect(400);
  office.sample = true;
  await post(admin, office).expect(200);
  await post(admin, office).expect(409);
  const added = await read(admin);
  assert.equal(added.summary.activeOffices, before.summary.activeOffices + 1);
  const officeId = added.offices.find((o) => o.name === office.name).id;
  await post(admin, {
    ...office, id: officeId, building: "A", contact: "Front desk", hours: "9 to 5",
    sample: false, active: false, department_id: 1,
  }).expect(200);
  const saved = (await read(admin)).offices.find((o) => o.id === officeId);
  assert.equal(saved.active, 0);
  assert.equal(saved.sample, 0);
  assert.equal(saved.building, "A");
  const base = {
    title: "Notebook", kind: "Lost", description: "Lined pages",
    private_detail: "mark", event_date: "2026-01-01", event_time: "10:00",
    location_id: 1, category_id: 1,
  };
  const report = async (props) =>
    (await post(member, { ...base, ...props }, "report").expect(200)).body.id;
  const lost = await report({});
  const second = await report({});
  const found = await report({ kind: "Found", office_id: 1 });
  const created = await read(admin);
  assert.equal(created.summary.activeReports, before.summary.activeReports + 3);
  assert.equal(created.recovery.lost, before.recovery.lost + 2);
  const hide = { action: "report", id: lost, hidden: true };
  await post(admin, hide).expect(200);
  await post(admin, hide).expect(409);
  const hidden = await read(admin);
  assert.equal(hidden.recovery.lost, before.recovery.lost + 1);
  assert.equal(hidden.summary.hiddenReports, before.summary.hiddenReports + 1);
  assert.equal(hidden.reports.find((r) => r.id === lost).status, "Active");
  await post(admin, { ...hide, hidden: false }).expect(200);
  await post(admin, { report: lost, reason: "Please review" }, "abuse").expect(200);
  const flagged = await read(admin);
  assert.equal(flagged.summary.openComplaints, before.summary.openComplaints + 1);
  const complaint = flagged.complaints.find((c) => c.report_id === lost);
  const resolve = { action: "resolve", id: complaint.id };
  await post(admin, resolve).expect(200);
  await post(admin, resolve).expect(409);
  for (const [id, status] of [[lost, "Recovered"], [second, "Archived"], [found, "Returned"]]) {
    await post(member, { status }, "report/" + id + "/status").expect(200);
  }
  const done = await read(admin);
  assert.equal(done.summary.openComplaints, before.summary.openComplaints);
  assert.equal(done.summary.activeReports, before.summary.activeReports);
  assert.equal(done.summary.activeOffices, before.summary.activeOffices);
  assert.equal(done.recovery.recovered, before.recovery.recovered + 1);
  assert.equal(done.recovery.returned, before.recovery.returned + 1);
  assert.equal(done.recovery.lost, before.recovery.lost + 2);
  assert.equal(done.recovery.percent, Math.round(1000 * done.recovery.recovered / done.recovery.lost) / 10);
  assert.deepEqual(done.logs.filter((l) => l.user_id === uid).map((l) => l.event), [
    "Resolved complaint #" + complaint.id,
    "Restored report #" + lost, "Hid report #" + lost,
    "Deactivated office #" + officeId, "Created office #" + officeId,
  ]);
  await post(admin, { action: "report", id: 2147483647 }).expect(404);
  await post(admin, { action: "invalid", id: lost }).expect(400);
  await post(admin, hide).expect(200);
  const excluded = (await read(admin)).recovery;
  assert.equal(excluded.recovered, before.recovery.recovered);
  assert.equal(excluded.lost, before.recovery.lost + 1);
});
