// Run against the built app on localhost:3000. Only static files reach the server.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const url = "http://localhost:3000/";
const sizes = [
  [320, 568], [375, 812], [390, 844], [414, 896], [768, 1024],
  [1024, 768], [1366, 768], [1440, 900], [1920, 1080],
];
const departments = [{ id: 1, name: "Computer Systems Engineering" }];
const offices = [{ id: 1, name: "Computer Science Office", active: 1, sample: 1 }];
const items = ["Lost", "Found"].map((kind, i) => ({
  kind, id: i + 1, mine: 1, status: "Active", title: "Brown leather wallet",
  category_id: 1, location_id: 1, event_date: "2026-12-10", event_time: "14:30:00",
  description: "Wallet left near the library entrance.",
}));
const feed = {
  items, offices, claims: [], matches: [], blocks: [],
  categories: [{ id: 1, name: "Wallet" }],
  locations: [{ id: 1, name: "Central Library" }],
  chats: [{ id: 1, report_id: 1, peer: 2, title: items[0].title }],
  alerts: Array.from({ length: 100 }, (_, i) => ({
    id: i + 1, target: "item/1", body: "Possible match for your lost report.",
    created: "2026-12-11 10:00:00",
  })),
};
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  channel: process.env.CHROME_PATH ? undefined : "msedge",
});
const errors = [];
async function pageFor(role) {
  const p = await browser.newPage();
  p.setDefaultTimeout(12000);
  const user = role === "guest" ? null : {
    id: 1, full_name: "Test Member", email: "member@example.org",
    active: 1, verified: 1, department_id: 1, role: "Student", admin: Number(role === "admin"),
  };
  const responses = {
    session: { user, departments, local: true },
    feed,
    admin: {
      users: [user], reports: items, offices, complaints: [], logs: [], stats: [],
      summary: { activeUsers: 1, activeReports: 2, hiddenReports: 0, activeOffices: 1, openComplaints: 0 },
      recovery: { lost: 1, recovered: 0, percent: 0, returned: 0 },
    },
  };
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/socket.io/**", (r) => r.abort());
  await p.route("**/api/**", (r) => {
    const key = new URL(r.request().url()).pathname.slice(5);
    if (r.request().method() !== "GET" || !responses[key]) {
      errors.push("Unexpected request " + key);
      return r.abort();
    }
    return r.fulfill({ json: responses[key] });
  });
  await p.goto(url);
  await p.locator("#privacy a").waitFor();
  return p;
}

async function inspect(p, name) {
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => document.fonts.ready);
    const issues = await p.evaluate(() => {
      const problems = [];
      for (const node of document.querySelectorAll(
        "html,header,.hero > div,.filters,.status-filters,.btn,button,article,.panel,label,.pair,.line,.admin-content,table",
      )) {
        if (node.clientWidth && node.scrollWidth > node.clientWidth + 1)
          problems.push(node.className || node.tagName);
      }
      const header = document.querySelector("header");
      if (header) {
        const parts = [...header.children].filter((e) => e.offsetWidth);
        for (let i = 1; i < parts.length; i++)
          if (parts[i - 1].getBoundingClientRect().right > parts[i].getBoundingClientRect().left)
            problems.push("header overlap");
      }
      const hero = document.querySelector(".hero");
      if (hero) {
        const img = hero.querySelector("img");
        if (!img.naturalWidth || getComputedStyle(img).position !== "absolute" ||
            getComputedStyle(img).objectFit !== "cover" || img.offsetHeight < hero.clientHeight ||
            !getComputedStyle(hero, "::before").backgroundImage.includes("gradient"))
          problems.push("hero background");
      }
      const [lost, found] = document.querySelectorAll(".report-actions a");
      if (lost && (lost.offsetTop !== found.offsetTop ||
        Math.abs(lost.offsetWidth - found.offsetWidth) > 1 || lost.offsetHeight !== found.offsetHeight))
        problems.push("report button alignment");
      return problems;
    });
    assert.deepEqual(issues, [], name + " at " + width + "px: " + issues.join(", "));
  }
  console.log(name, "passed at", sizes.length, "widths");
}

async function home(p, signed) {
  await p.locator(".hero img").evaluate((img) => img.decode());
  assert.equal(await p.locator('header [href="#login"]').count(), signed ? 0 : 1);
  assert.equal(await p.locator('header [href="#signup"]').count(), signed ? 0 : 1);
  assert.equal(await p.locator(".hero small").count(), signed ? 0 : 1);
  assert.equal(await p.locator("#privacy a").getAttribute("href"), signed ? "#dashboard" : "#signup");
  assert.equal((await p.locator("#privacy a").innerText()).trim(), signed ? "Go to Dashboard" : "Join QUEST Finder");
  await inspect(p, signed ? "Signed-in home" : "Guest home");
  for (const kind of ["Lost", "Found"]) {
    await p.locator('.hero a[href="#' + kind + '"]').click();
    if (signed) await p.getByRole("heading", { name: "Report a " + kind.toLowerCase() + " item" }).waitFor();
    else await p.getByRole("heading", { name: "Welcome back" }).waitFor();
    await p.goBack();
    await p.locator(".hero").waitFor();
  }
  await p.locator("#privacy a").click();
  await p.waitForURL("**/#" + (signed ? "dashboard" : "signup"));
}

try {
  const guest = await pageFor("guest");
  await home(guest, false);
  for (const [path, title] of [
    ["signup", "Create your account"], ["login", "Welcome back"], ["reset", "Reset password"],
  ]) {
    await guest.goto(url + "#" + path);
    await guest.getByRole("heading", { name: title }).waitFor();
    await inspect(guest, path);
  }
  await guest.close();

  const member = await pageFor("member");
  await home(member, true);
  assert.equal(await member.locator('nav [href="#admin"]').count(), 0);
  await member.close();

  const p = await pageFor("admin");
  for (const path of ["dashboard", "browse", "mine", "messages", "alerts", "offices", "profile", "admin"]) {
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator("nav").waitFor({ state: "hidden" });
    await p.locator(".mobile").click();
    await p.locator("nav").waitFor();
    await p.locator('nav a[href="#' + path + '"]').click();
    await p.locator("nav").waitFor({ state: "hidden" });
    await p.locator('nav [aria-current="page"][href="#' + path + '"]').waitFor({ state: "attached" });
    if (path === "admin") {
      await p.locator(".admin-cards").waitFor();
      await p.locator("details").evaluateAll((list) => list.forEach((item) => item.open = true));
    }
    await inspect(p, path);
    if (["dashboard", "browse", "mine"].includes(path)) {
      for (const type of ["Lost", "Found", "All"]) {
        await p.locator(".status-filters").getByText(type, { exact: true }).click();
        assert.equal(await p.locator(".status-filters [aria-pressed=true]").innerText(), type);
      }
      for (const kind of ["Lost", "Found"]) {
        const action = p.locator('.board-header [href="#' + kind + '"]');
        await p.mouse.move(0, 0);
        assert.equal(await action.evaluate((a) => getComputedStyle(a).backgroundColor), "rgb(255, 255, 255)");
        await action.click();
        await p.getByRole("heading", { name: "Report a " + kind.toLowerCase() + " item" }).waitFor();
        if (path === "dashboard") {
          if (kind === "Found") await p.locator("input[type=checkbox]").check();
          await inspect(p, kind);
        }
        await p.goBack();
        await p.locator(".filters").waitFor();
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log("Responsive checks passed.");
} finally {
  await browser.close();
}
