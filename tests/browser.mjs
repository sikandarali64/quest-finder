import "dotenv/config";
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import sharp from "sharp";
import { tmpdir } from "node:os";
import { join } from "node:path";
assert(
  process.env.DB_NAME?.endsWith("_test") &&
    process.env.MAIL_MODE === "console" &&
    process.env.MEDIA_MODE === "local" &&
    process.env.NODE_ENV !== "production",
);
const email = "demo" + randomUUID().slice(0, 8) + "@quest.edu.pk";
const port = Number(process.env.BROWSER_TEST_PORT || 3100);
assert(Number.isInteger(port) && port > 0 && port < 65536 && port !== 3000);
const url = "http://127.0.0.1:" + port;
const proc = spawn(process.execPath, ["backend/server.js"], {
  // This isolated server must emit the signup code to its private stdout pipe.
  env: { ...process.env, NODE_ENV: "development", ADMIN_EMAIL: email, PORT: port,
    APP_URL: url, RUN_MAINTENANCE: "false" },
});
let out = "";
proc.stdout.on("data", (b) => (out += b));
proc.stderr.pipe(process.stderr);
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  const p = await browser.newPage();
  const errors = [];
  const polling = process.env.QUEST_SERVERLESS === "true";
  let socketCount = 0, uploadCount = 0;
  p.on("websocket", () => socketCount++);
  p.on("request", (r) => {
    if (r.url() === url + "/api/upload") uploadCount++;
  });
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(9000);
  const click = (label) =>
    p
      .getByText(label, { exact: true })
      .filter({ visible: true })
      .first()
      .click();
  const field = (k, v) => p.locator("[name=" + k + "]").fill(v);
  const otp = p.locator('input[name="code"]');
  const checkOtpInput = async () => {
    assert.equal(await otp.getAttribute("inputmode"), "numeric");
    assert.equal(await otp.getAttribute("autocomplete"), "one-time-code");
    for (const invalid of ["", "12345", "1234567", "123a456", "123-456"]) {
      await otp.fill(invalid);
      assert.equal(await otp.evaluate((input) => input.checkValidity()), false);
    }
    await otp.fill("");
    await otp.pressSequentially("012345");
    assert.equal(await otp.evaluate((i) => i.checkValidity() && i.value === "012345"), true);
    await otp.fill("");
  };
  // Exercise a complete email selection in one input event without copying a live OTP.
  const enterEmailCode = async (digits) => {
    await otp.focus();
    await p.keyboard.insertText(
      " \u200e" + digits.slice(0, 3) + "\u00a0\u200b" + digits.slice(3) + "\ufeff ",
    );
    assert(await otp.evaluate((i) => i.checkValidity()));
  };
  const wait = async (re) => {
    for (let i = 0; i < 80; i++) {
      if (re.test(out)) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw Error("Server or local code unavailable");
  };
  await wait(/QUEST Finder/);
  await p.goto(url);
  async function inspect(name) {
    await p.waitForSelector("h1,h2");
    for (const width of [320, 390, 768, 1152, 1400]) {
      await p.setViewportSize({ width, height: 850 });
      await p.evaluate(() => document.fonts.ready);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " overflow " + width,
      );
      if (process.env.CAPTURE && width === 1400)
        await p.screenshot({ path: join(tmpdir(), name + ".png") });
    }
  }
  async function checkMobileNavigation() {
    const menu = p.getByRole("button", { name: "Menu" });
    const nav = p.locator("#main-nav");
    await p.setViewportSize({ width: 320, height: 568 });
    await menu.click();
    await nav.waitFor();
    assert(await nav.locator("a:visible").evaluateAll((links) =>
      links.length > 0 && links.every((link) => link.offsetHeight >= 44),
    ));
    await p.keyboard.press("Escape");
    await nav.waitFor({ state: "hidden" });
    assert(await menu.evaluate((button) => button === document.activeElement));
    await p.setViewportSize({ width: 740, height: 320 });
    await menu.click();
    await nav.waitFor();
    assert(await nav.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return box.bottom <= innerHeight && el.scrollHeight <= el.clientHeight;
    }));
    await nav.locator('a[href="#mine"]').click();
    await p.waitForSelector('h2:text("My reports & claims")');
    await nav.waitFor({ state: "hidden" });
    await p.setViewportSize({ width: 360, height: 720 });
    const actions = p.locator(".board-header .btn");
    assert(await actions.evaluateAll((links) =>
      links.length === 2 &&
      links[0].offsetTop === links[1].offsetTop &&
      Math.abs(links[0].offsetWidth - links[1].offsetWidth) <= 1,
    ));
    for (const type of ["Lost", "Found", "All"]) {
      await p.locator(".status-filters").getByText(type, { exact: true }).click();
      assert.equal(await p.locator(".status-filters [aria-pressed=true]").innerText(), type);
    }
    await menu.click();
    await nav.locator('a[href="#dashboard"]').click();
    await p.waitForSelector('h2:text("Welcome back")');
    await p.setViewportSize({ width: 1400, height: 850 });
  }
  await inspect("home");
  for (const [path, heading] of [["/privacy", "Privacy Policy"], ["/terms", "Terms of Service"]]) {
    const link = p.locator('footer a[href="' + path + '"]');
    assert.equal(await link.innerText(), heading);
    await link.click();
    await p.getByRole("heading", { name: heading, exact: true }).waitFor();
    assert.equal(await p.locator("script").count(), 0);
    await inspect(heading);
    await p.getByText("Back to home", { exact: true }).click();
    await p.locator(".hero").waitFor();
  }
  console.log("Public policy pages and responsive layouts passed");
  await click("Create account");
  await p.waitForSelector("[name=full_name]");
  await inspect("signup");
  await field("full_name", "Demo Student");
  await field("roll_no", "TEST01");
  await field("phone", "03000000000");
  await p.locator("[name=department_id]").selectOption("1");
  await field("email", email.toUpperCase());
  assert.equal(await p.locator("[name=email]").inputValue(), email);
  await checkOtpInput();
  await click("Send verification code");
  await wait(/code is (\d+)/);
  await otp.pressSequentially(out.match(/code is (\d+)/)[1]);
  const pass = randomUUID();
  await field("password", pass);
  await field("confirmation", pass);
  await click("Create account");
  await p.waitForSelector(".filters");
  await inspect("dashboard");
  await checkMobileNavigation();
  await click("I lost an item");
  await p.waitForSelector("[name=title]");
  await inspect("lost");
  await field("title", "Travel Bag");
  await p.locator("[name=category_id]").selectOption({ label: "Bag" });
  await p.locator("[name=location_id]").selectOption("1");
  await field("event_date", "2026-01-01");
  await field("event_time", "10:10");
  await field("description", "Small bag");
  await field("private_detail", "red stitch");
  if (polling) {
    const buffer = Buffer.alloc(5 * 1024 * 1024);
    const png = await sharp({ create: { width: 3, height: 4, channels: 3, background: "blue" } }).png().toBuffer();
    png.copy(buffer);
    await p.locator("[name=listing]").setInputFiles({ name: "bag.png", mimeType: "image/png", buffer });
  }
  await click("Save report");
  await p.waitForSelector('h2:text("Travel Bag")', { timeout: 30000 });
  if (polling) {
    assert.equal(uploadCount, 2);
    await p.waitForFunction(() => document.querySelector('img[src^="/api/image/"]')?.naturalWidth > 0);
    console.log("Bounded browser upload and authorized image delivery passed");
  }
  await p.reload();
  await p.waitForSelector('h2:text("Travel Bag")');
  await click("Dashboard");
  await click("I found an item");
  await p.waitForSelector("[name=office_id]");
  await inspect("found");
  await field("title", "Blue wallet");
  await p.locator("[name=category_id]").selectOption({ label: "Wallet" });
  await p.locator("[name=location_id]").selectOption("1");
  await field("event_date", "2026-01-02");
  await field("event_time", "11:10");
  await field("description", "Small blue wallet");
  await p.locator("[name=office_id]").selectOption("1");
  await p.getByLabel("I handed this item to the receiving officer.").check();
  await field("instructions", "Ask the clerk and bring proof");
  await click("Save report");
  await p.waitForSelector('h2:text("Blue wallet")');
  await p.reload();
  await p.waitForSelector('h2:text("Blue wallet")');
  await p.getByText("Ask the clerk and bring proof").first().waitFor();
  const foundUrl = p.url();
  console.log("Lost and Found submitted and reloaded");
  await click("Sign out");
  await p.waitForSelector(".hero");
  const member = "member" + randomUUID().slice(0, 8) + "@quest.edu.pk";
  await click("Create account");
  await field("full_name", "Test Member");
  await field("roll_no", "TEST02");
  await field("phone", "03000000000");
  await p.locator("[name=department_id]").selectOption("1");
  await field("email", member);
  out = "";
  await click("Send verification code");
  await wait(/code is (\d+)/);
  await enterEmailCode(out.match(/code is (\d+)/)[1]);
  const memberPass = randomUUID();
  await field("password", memberPass);
  await field("confirmation", memberPass);
  await click("Create account");
  await p.waitForSelector(".filters");
  assert.equal(await p.locator('nav a[href="#admin"]').count(), 0);
  await p.goto(url + "/#admin");
  await p.locator('a[href="#dashboard"]').last().waitFor();
  assert.equal(await p.locator(".admin-page").count(), 0);
  assert.equal((await p.request.get(url + "/api/admin")).status(), 403);
  await p.goto(foundUrl);
  await field("body", "Is the wallet at reception?");
  await click("Send private message");
  await p.locator(".thread .sent").waitFor();
  const chatUrl = p.url();
  await p.goto(foundUrl);
  await click("Report abuse");
  const reason = "Browser review " + randomUUID().slice(0, 8);
  await field("reason", reason);
  await click("Send complaint");
  await p.getByRole("status").filter({ hasText: "Complaint sent" }).waitFor();
  await click("Sign out");
  await p.waitForSelector(".hero");
  await click("Sign in");
  await click("Forgot password?");
  await p.getByRole("heading", { name: "Reset password" }).waitFor();
  await field("email", email.toUpperCase());
  await checkOtpInput();
  out = "";
  await click("Send verification code");
  await wait(/code is (\d+)/);
  await enterEmailCode(out.match(/code is (\d+)/)[1]);
  const resetPass = randomUUID();
  await field("password", resetPass);
  await field("confirmation", resetPass);
  await click("Save password");
  await p.waitForURL("**/#login");
  await p.getByRole("heading", { name: "Welcome back" }).waitFor();
  await field("email", email.toUpperCase());
  await field("password", resetPass);
  await click("Sign in");
  await p.locator('nav a[href="#admin"]').waitFor();
  console.log("Manual and formatted OTP input, signup and password reset passed");
  await click("Admin");
  await p.waitForSelector('h2:text("Administration")');
  await p.getByText("Recovery statistics", { exact: true }).waitFor();
  await inspect("admin");
  p.on("dialog", (dialog) => dialog.accept());
  const panel = (label) => p.locator(".admin-page details").filter({
    has: p.locator("summary", { hasText: label }),
  });
  const open = async (label) => {
    const section = panel(label);
    await section.locator("summary").click();
    return section;
  };
  const offices = await open("Collection offices");
  const officeName = "Browser " + randomUUID().slice(0, 8);
  await offices.locator("[name=name]").fill(officeName);
  await click("Save office");
  const list = offices.getByLabel("Edit office");
  await list.selectOption({ label: officeName + " · Sample" });
  await offices.getByLabel("Active", { exact: true }).uncheck();
  await click("Save office");
  await list.selectOption({ label: officeName + " · Inactive · Sample" });
  assert.equal(await offices.getByLabel("Active", { exact: true }).isChecked(), false);
  const reports = await open("Moderate listings");
  const first = reports.locator(".admin-row").filter({ hasText: "Blue wallet" }).first();
  await first.getByRole("button", { name: "Hide" }).click();
  await first.getByRole("button", { name: "Restore" }).click();
  await first.getByRole("button", { name: "Hide" }).waitFor();
  const logs = await open("Activity log");
  await logs.getByText("Restored report", { exact: false }).first().waitFor();
  const users = await open("Users");
  await users.getByRole("searchbox").fill(email);
  assert.equal(await users.locator(".admin-row b").innerText(), "Admin");
  assert.equal(await users.locator(".admin-row button").count(), 0);
  await users.getByRole("searchbox").fill(member);
  await users.getByRole("button", { name: "Suspend", exact: true }).click();
  await users.getByRole("button", { name: "Activate", exact: true }).click();
  await users.getByRole("button", { name: "Suspend", exact: true }).waitFor();
  const complaints = await open("Abuse complaints");
  const complaint = complaints.locator(".admin-row").filter({ hasText: reason });
  await complaint.getByRole("button", { name: "Resolve" }).click();
  await complaint.getByText("Resolved", { exact: true }).waitFor();
  await logs.getByText("Resolved complaint", { exact: false }).first().waitFor();
  await inspect("admin-open");
  console.log("Admin navigation after login, dashboard, moderation, office editor and activity log passed");
  await p.goto(foundUrl);
  await click("Archive report");
  await p.getByText("Reopen report", { exact: true }).waitFor();
  await p.goto(chatUrl);
  await p.locator(".thread .reply").waitFor();
  await p.getByText("This conversation is read-only.", { exact: true }).waitFor();
  assert.equal(await p.locator("[name=body]").count(), 0);
  assert.equal(await p.getByRole("button", { name: "Send private message" }).count(), 0);
  await p.goto(foundUrl);
  await click("Reopen report");
  await p.getByText("Archive report", { exact: true }).waitFor();
  await p.goto(chatUrl);
  await p.locator("[name=body]").waitFor();
  console.log("Archived chat stays readable and reopens with the report");
  if (polling) {
    const second = await browser.newContext();
    try {
      const submit = (path, data) => second.request.post(url + "/api/" + path, {
        headers: { "X-Quest": "1" }, data,
      });
      assert.equal((await submit("auth/login", { email: member, password: memberPass })).status(), 200);
      const chat = Number(new URL(chatUrl).hash.split("/")[1]);
      const body = "Checking the collection time";
      assert.equal((await submit("message", { chat, body })).status(), 200);
      await p.locator(".thread .reply").filter({ hasText: body }).waitFor({ timeout: 20000 });
      console.log("Chat received a second session's message through polling");
    } finally {
      await second.close();
    }
  }
  await click("Sign out");
  await p.waitForURL("**/#home");
  await p.waitForSelector(".hero");
  if (polling) assert.equal(socketCount, 0);
  assert.deepEqual(errors, []);
  console.log("Browser PASS");
} finally {
  await browser?.close();
  proc.kill();
}
