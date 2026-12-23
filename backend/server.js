import express, { Router } from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { throttle } from "./limits.js";
import helmet from "helmet";
import { sql, env, prod, vercel, serverless, check, id, str, departmentId } from "./db.js";
import { configureProxy } from "./proxy.js";
import { admin } from "./admin.js";
import { auth, identity, phone, token } from "./auth.js";
import { reports, notify, setSignal, maintenance, quiet } from "./reports.js";
import { pathToFileURL } from "node:url";
export const app = express(),
  server = createServer(app);
const api = Router();
if (prod) configureProxy(app, env);
const originOK = (o) =>
  o === env.APP_URL ||
  (!prod && /^http:\/\/(localhost|127\.0\.0\.1):(3000|5173)$/.test(o));
// In polling mode every refresh goes through TiDB-backed session middleware.
app.locals.disconnectSession = app.locals.disconnectUser = () => {};
if (!serverless) attachSockets();
function attachSockets() {
  const io = new Server(server, {
    allowRequest: (req, done) =>
      done(null, !req.headers.origin || originOK(req.headers.origin)),
  });
  io.use(async (s, next) => {
    try {
      const u = await identity(s.request.headers.cookie);
      if (!u) return next(Error("Login required"));
      s.data.uid = u.id;
      s.data.session = token(s.request.headers.cookie);
      next();
    } catch {
      next(Error("Cannot connect"));
    }
  });
  app.locals.disconnectSession = (key) => io.in("session:" + key).disconnectSockets(true);
  app.locals.disconnectUser = (uid) => io.in("u" + uid).disconnectSockets(true);
  io.on("connection", async (s) => {
    const { uid, session } = s.data;
    s.join(["session:" + session, "u" + uid]);
    try {
      // Cover a logout during the handshake and expire idle connections on DB time.
      const [row] = await sql(
        "SELECT TIMESTAMPDIFF(SECOND,NOW(),expires) ttl FROM sessions WHERE token=? AND user_id=?",
        [session, uid],
      );
      if (!s.connected) return;
      if (!row || row.ttl <= 0) return s.disconnect(true);
      const timer = setTimeout(() => s.disconnect(true), row.ttl * 1000);
      s.once("disconnect", () => clearTimeout(timer));
    } catch {
      s.disconnect(true);
    }
  });
  setSignal((uid) => io.to("u" + uid).emit("refresh"));
}
app.use(
  helmet({
    strictTransportSecurity: prod ? undefined : false,
    contentSecurityPolicy: {
      directives: {
        "img-src": ["'self'", "blob:", "data:"],
        "upgrade-insecure-requests": prod ? [] : null,
      },
    },
  }),
);
app.use("/api", api);
api.use((r, res, next) => {
  res.set("Cache-Control", "no-store");
  if (r.method !== "GET")
    check(
      r.get("X-Quest") === "1" &&
        (!r.get("Origin") || originOK(r.get("Origin"))),
      "Request origin not allowed.",
      403,
    );
  next();
});
api.use(
  throttle("api", {
    windowMs: 60000,
    limit: 500,
    message: { error: "Please slow down." },
  }),
  express.json({ limit: "20kb" }),
  auth,
);
api.use(async (r, res, next) => {
  r.user = await identity(r.headers.cookie);
  check(r.user, "Please sign in again.", 401);
  r.uid = r.user.id;
  next();
});
api.use("/admin", admin);
api.use(reports);
api.post("/profile", async (r, res) => {
  await sql("UPDATE users SET full_name=?,phone=?,department_id=? WHERE id=?", [
    str(r.body.full_name, 80, 2),
    phone(r.body.phone),
    await departmentId(r.body.department_id),
    r.uid,
  ]);
  res.json({ ok: true });
});
api.post("/read", async (r, res) => {
  await sql("UPDATE notifications SET seen=1 WHERE user_id=?", [r.uid]);
  res.json({ ok: true });
});
async function thread(r, key) {
  const [c] = await sql(
    "SELECT v.*,a.user_id,a.hidden,a.status FROM conversations v JOIN reports a ON a.id=v.report_id WHERE v.id=? AND (a.user_id=? OR v.visitor_id=?)",
    [key, r.uid, r.uid],
  );
  check(c, "Private conversation.", 403);
  c.peer = r.uid === c.user_id ? c.visitor_id : c.user_id;
  return c;
}
api.get("/chat/:id", async (r, res) => {
  const c = await thread(r, id(r.params.id));
  const messages = await sql(
    "SELECT id,body,created,sender_id=? AS mine FROM messages WHERE conversation_id=? ORDER BY created,id",
    [r.uid, c.id],
  );
  res.json({ messages });
});
api.post(
  "/message",
  throttle("message", {
    windowMs: 60000,
    limit: 30,
    message: { error: "Message limit reached." },
  }),
  async (r, res) => {
    const b = r.body,
      body = str(b.body, 1000, 1);
    let key;
    if (b.chat) key = id(b.chat);
    else {
      const [a] = await sql(
        "SELECT * FROM reports WHERE id=? AND status='Active' AND NOT hidden",
        [id(b.report)],
      );
      check(a && a.user_id !== r.uid, "Choose another user’s active report.");
      await sql(
        "INSERT IGNORE INTO conversations(report_id,visitor_id) VALUES(?,?)",
        [a.id, r.uid],
      );
      key = (
        await sql(
          "SELECT id FROM conversations WHERE report_id=? AND visitor_id=?",
          [a.id, r.uid],
        )
      )[0].id;
    }
    const c = await thread(r, key);
    check(
      !c.hidden && c.status === "Active",
      "This conversation is read-only.",
    );
    check(
      !(
        await sql(
          "SELECT 1 FROM blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)",
          [r.uid, c.peer, c.peer, r.uid],
        )
      ).length,
      "Messaging unavailable.",
      403,
    );
    await sql(
      "INSERT INTO messages(conversation_id,sender_id,body) VALUES (?,?,?)",
      [key, r.uid, body],
    );
    await notify(
      c.peer,
      "New private message on report #" + c.report_id + ".",
      "chat/" + key,
    );
    res.json({ id: key });
  },
);
api.post("/block", async (r, res) => {
  const c = await thread(r, id(r.body.chat));
  await sql(
    r.body.block
      ? "INSERT IGNORE INTO blocks VALUES(?,?)"
      : "DELETE FROM blocks WHERE user_id=? AND blocked_id=?",
    [r.uid, c.peer],
  );
  res.json({ ok: true });
});
api.post("/abuse", async (r, res) => {
  const c = r.body.chat ? await thread(r, id(r.body.chat)) : null;
  const rid = c?.report_id || id(r.body.report);
  check(
    c ||
      (await sql("SELECT id FROM reports WHERE id=? AND NOT hidden", [rid]))
        .length,
  );
  await sql(
    "INSERT INTO abuse_reports(user_id,report_id,conversation_id,reason) VALUES(?,?,?,?)",
    [r.uid, rid, c?.id || null, str(r.body.reason, 500, 3)],
  );
  res.json({ ok: true });
});
api.use((r, res) => res.status(404).json({ error: "Unknown request." }));
app.use(express.static("dist", { extensions: ["html"] }));
app.use((e, r, res, next) => {
  if (!e.public) console.error(e.code || e.name);
  const msg = e.public
    ? e.message
    : e.code === "ER_DUP_ENTRY"
      ? "That record already exists."
      : e.name === "MulterError"
        ? "Choose up to 3 listing images and 1 proof, 5 MB each."
        : e.code?.startsWith("ER_")
          ? "Check the supplied values."
          : "Request failed. Check your server configuration.";
  res
    .status(e.public ? e.status : e.name === "MulterError" ? 400 : 500)
    .json({ error: msg });
});
if (
  !vercel &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await sql("SELECT id FROM reports LIMIT 1");
  server.listen(Number(env.PORT || 3000), prod ? "0.0.0.0" : "127.0.0.1", () =>
    console.log("QUEST Finder", env.APP_URL || "http://localhost:3000"),
  );
  if (env.RUN_MAINTENANCE !== "false") {
    quiet(maintenance());
    setInterval(() => quiet(maintenance()), 3600000).unref();
  }
}
