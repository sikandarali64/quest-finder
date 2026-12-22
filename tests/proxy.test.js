import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { rateLimit } from "express-rate-limit";
import request from "supertest";
import { configureProxy } from "../backend/proxy.js";

function fixture(proxies, header) {
  const app = express();
  configureProxy(app, { TRUSTED_PROXY_CIDRS: proxies, PROXY_IP_HEADER: header });
  app.get("/ip", (req, res) => res.send(req.ip));
  app.get("/limited", rateLimit({ limit: 1, windowMs: 60000 }), (req, res) => res.sendStatus(200));
  return request(app);
}

test("proxy trust defaults off and rejects invalid or unlimited trust settings", () => {
  const app = express();
  configureProxy(app, {});
  assert.equal(app.get("trust proxy"), false);
  for (const value of ["true", "*", "1", "0.0.0.0/0", "::/0", "192.0.2.1/33", "127.0.0.1,", "bad"])
    assert.throws(() => fixture(value), /TRUSTED_PROXY_CIDRS/);
  assert.throws(() => fixture("", "X-Real-IP"));
  assert.throws(() => fixture("127.0.0.1", "Other"));
});

test("only trusted peers supply rate-limit addresses, stopping at the nearest untrusted hop", async () => {
  const local = fixture("192.0.2.0/24");
  const direct = (await local.get("/ip")).text;
  await local.get("/ip").set("X-Forwarded-For", "192.0.2.10").expect(200, direct);
  const trusted = fixture("127.0.0.1, ::1, 192.0.2.0/24");
  await trusted.get("/ip").set("X-Forwarded-For", "203.0.113.7, 198.51.100.4, 192.0.2.9").expect(200, "198.51.100.4");
  await trusted.get("/limited").set("X-Forwarded-For", "198.51.100.4").expect(200);
  await trusted.get("/limited").set("X-Forwarded-For", "198.51.100.4").expect(429);
  await trusted.get("/limited").set("X-Forwarded-For", "198.51.100.5").expect(200);
});

test("X-Real-IP mode checks the direct peer and discards conflicting chains", async () => {
  const trusted = fixture("127.0.0.1, ::1", "X-Real-IP");
  const untrusted = fixture("192.0.2.0/24", "X-Real-IP");
  const direct = (await trusted.get("/ip")).text;
  const check = (client, ip, expected) => client.get("/ip")
    .set("X-Forwarded-For", "203.0.113.1").set("X-Real-IP", ip).expect(200, expected);
  await check(untrusted, "198.51.100.4", direct);
  await check(trusted, "198.51.100.4", "198.51.100.4");
  await check(trusted, "2001:db8::1", "2001:db8::1");
  await check(trusted, "invalid", direct);
  await check(trusted, "198.51.100.4, 198.51.100.5", direct);
});
