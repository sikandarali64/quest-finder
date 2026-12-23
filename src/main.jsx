import React, { useState as state } from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  MapPin,
  ClipboardPen,
  ShieldCheck,
  HandHeart,
  Wallet,
  Backpack,
  Calculator,
  Headphones,
  Book,
  KeyRound,
  ArrowRight,
  LockKeyhole,
  Package,
  Menu,
  X,
} from "lucide-react";
import "@fontsource-variable/dm-sans/index.css";
import "./style.css";
import photo from "./library.webp";

// Optional local portrait. A missing file keeps the initials without a failed request.
const portraits = import.meta.glob("./sikandar-ali.{webp,jpg,jpeg,png}", {
  eager: true,
  import: "default",
});
const portrait = portraits["./sikandar-ali.webp"] ?? Object.values(portraits)[0];

const go = (p) => (location.hash = p);
const logo = (
  <a className="logo" href="#home">
    <MapPin />
    QUEST <span>Finder</span>
  </a>
);
const steps = [
  [
    ClipboardPen,
    "Report an item",
    "Describe what you lost or found and where you last saw it.",
  ],
  [
    Search,
    "Find a match",
    "Search campus reports by item, category or location.",
  ],
  [
    HandHeart,
    "Verify and recover",
    "Confirm ownership with a unique detail before arranging a safe return.",
  ],
];
function Header({ user, exit, count, page }) {
  const [open, toggle] = state(false);
  const menu = React.useRef(null);
  const trigger = React.useRef(null);
  const active = { chat: "messages", edit: "mine", item: "browse" }[page] || page;
  const link = (to, label) => (
    <a href={"#" + to} aria-current={active === to ? "page" : undefined}>
      {label}
    </a>
  );
  React.useEffect(() => {
    if (!open) return;
    const closeOutside = (e) => {
      if (!menu.current?.contains(e.target) && !trigger.current?.contains(e.target))
        toggle(false);
    };
    const close = () => toggle(false);
    const desktop = window.matchMedia("(min-width: 1151px)");
    const closeOnDesktop = () => {
      if (desktop.matches) close();
    };
    desktop.addEventListener("change", closeOnDesktop);
    window.addEventListener("hashchange", close);
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    menu.current.querySelector("a")?.focus({ preventScroll: true });
    return () => {
      desktop.removeEventListener("change", closeOnDesktop);
      window.removeEventListener("hashchange", close);
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);
  if (user === undefined) return <header>{logo}</header>;
  return (
    <header onKeyDown={(e) => {
      if (open && e.key === "Escape") {
        toggle(false);
        trigger.current.focus();
      }
    }}>
      {logo}
      <nav
        id="main-nav"
        aria-label="Main"
        ref={menu}
        className={open ? "open" : ""}
        onClick={(e) => {
          if (e.target.closest("a")) toggle(false);
        }}
      >
        {user ? (
          <>
            {link("dashboard", "Dashboard")}
            {link("browse", "Browse items")}
            {link("mine", "My reports")}
            {link("messages", "Messages")}
            {link("alerts", <>Alerts {count > 0 && <b>{count}</b>}</>)}
            {link("offices", "Offices")}
            {link("profile", "Profile")}
            {!!user.admin && link("admin", "Admin")}
          </>
        ) : (
          <>
            {link("home", "Home")}
            {link("browse", "Browse items")}
            {link("how", "How it works")}
            {link("privacy", "Privacy & safety")}
          </>
        )}
      </nav>
      <div className="header-actions">
        {user ? (
          <button className="alt" onClick={exit}>
            Sign out
          </button>
        ) : (
          <>
            <a className="btn alt" href="#login">
              Sign in
            </a>
            <a className="btn" href="#signup">
              Create account
            </a>
          </>
        )}
        <button
          ref={trigger}
          aria-label="Menu"
          aria-controls="main-nav"
          aria-expanded={open}
          className="mobile"
          onClick={() => toggle(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}
function Home({ user }) {
  return (
    <>
      <section className="hero">
        <img src={photo} alt="QUEST Central Library" fetchPriority="high" />
        <div>
          <h1>
            Lost something
            <br />
            on campus?
          </h1>
          <p>
            Report what you lost, help a classmate find what’s missing, and get
            belongings back to their rightful owners.
          </p>
          <Actions />
          {user === null && (
            <small>
              <LockKeyhole size={14} /> Sign in with your QUEST email to get
              started.
            </small>
          )}
        </div>
        <em>
          <MapPin size={14} />
          Central Library, QUEST
        </em>
      </section>
      <section id="how">
        <h2>How QUEST Finder works</h2>
        <p>Two ways to help. Report what you lost or what you found.</p>
        <div className="cards">
          {steps.map(([Icon, title, body]) => (
            <article key={title}>
              <h3>
                <i>
                  <Icon />
                </i>
                {title}
              </h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>
      <section id="privacy" className="band">
        <div>
          <h3>A private campus platform</h3>
          <p>
            Keep contact details and identifying marks out of posts. Meet at a
            staffed campus desk for returns.
          </p>
        </div>
        {user !== undefined && (
          <a className="btn" href={user ? "#dashboard" : "#signup"}>
            {user ? "Go to Dashboard" : "Join QUEST Finder"} <ArrowRight />
          </a>
        )}
      </section>
      <section className="developer">
        {portrait ? (
          <img className="developer-avatar" src={portrait} alt="Sikandar Ali" />
        ) : (
          <span className="developer-avatar" aria-hidden="true">SA</span>
        )}
        <div>
          <small>Meet the developer</small>
          <h3>Sikandar Ali</h3>
          <p>Computer Systems Engineering <span>QUEST Nawabshah</span></p>
        </div>
        <a className="btn alt" href="https://github.com/sikandarali64">
          GitHub <ArrowRight />
        </a>
      </section>
    </>
  );
}
function Actions() {
  return (
    <div className="report-actions">
      <a className="btn" href="#Lost">
        <Search />I lost an item
      </a>
      <a className="btn alt" href="#Found">
        <HandHeart />I found an item
      </a>
    </div>
  );
}
import { io } from "socket.io-client";
import { Field, api, back, row, prepareUpload } from "./common";
import { Report, Detail, Office } from "./reports";
import { Messages } from "./community";
import { Admin } from "./admin";

// Clean email formatting before native validation. Visible mistakes must still fail.
const otpFormatting = /[\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cc}]/gu;
function cleanOtp({ currentTarget: input }) {
  const raw = input.value;
  const clean = raw.replace(otpFormatting, "");
  if (clean === raw) return;
  const caret = raw.slice(0, input.selectionStart).replace(otpFormatting, "").length;
  input.value = clean;
  input.setSelectionRange(caret, caret);
}

function Auth({ mode, session, logo, run, refresh }) {
  const [role, set] = state("Student");
  const signup = mode === "signup",
    code = mode !== "login";
  return (
    <main className="auth">
      <aside>
        {logo}
        <h1>
          Bring lost things
          <br /> back home.
        </h1>
        <p>A shared lost and found for QUEST students, faculty and staff.</p>
        <article>
          <h3>
            <ShieldCheck />
            University-only access
          </h3>
          <p>
            Keep identifying details private. Use your verified QUEST email to
            see reports.
          </p>
        </article>
      </aside>
      <section>
        <a href="#home">← Back to homepage</a>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            run(async () => {
              await api("auth/" + mode, f);
              if (mode === "reset") {
                go("login");
                return "Password changed. Please sign in.";
              }
              await refresh();
              if (["signup", "login"].includes(location.hash.slice(1)))
                go("dashboard");
            });
          }}
        >
          <h2>
            {signup
              ? "Create your account"
              : code
                ? "Reset password"
                : "Welcome back"}
          </h2>
          {signup && (
            <>
              <Field name="full_name" label="Full name" maxLength={80} />
              <Field
                name="role"
                label="Role"
                list={["Student", "Faculty", "Staff"]}
                value="Student"
                onChange={(e) => set(e.target.value)}
              />
              <Field
                name="department_id"
                label="Department"
                list={session.departments}
              />
              {role === "Student" && (
                <Field name="roll_no" label="Roll number" />
              )}
              <Field name="phone" label="Phone (private)" type="tel" />
            </>
          )}
          <Field
            name="email"
            type="email"
            label="University email"
            placeholder="you@quest.edu.pk"
            pattern="[^@ ]+@quest[.]edu[.]pk"
            onInput={({ currentTarget }) => {
              const normalized = currentTarget.value.trim().toLowerCase();
              if (normalized !== currentTarget.value) currentTarget.value = normalized;
            }}
            autoComplete="email"
          />
          {code && (
            <>
              <button
                type="button"
                className="alt"
                onClick={(e) => {
                  const input = e.target.form.elements.email;
                  if (input.reportValidity())
                    run(async () => {
                      await api("auth/code", {
                        email: input.value,
                        purpose: mode,
                      });
                      return "If eligible, your code was sent. Valid for 10 minutes.";
                    });
                }}
              >
                Send verification code
              </button>
              {session.local && (
                <small>
                  Local testing · Find the code in the server terminal.
                </small>
              )}
              <Field
                label="Six-digit code"
                name="code"
                pattern="[0-9]{6}"
                inputMode="numeric"
                autoComplete="one-time-code"
                onInput={cleanOtp}
                onBlur={cleanOtp}
              />
            </>
          )}
          <Field
            name="password"
            label={code ? "New password" : "Password"}
            type="password"
            minLength={10}
            maxLength={128}
            placeholder="At least 10 characters"
            autoComplete={code ? "new-password" : "current-password"}
          />
          {code ? (
            <Field
              name="confirmation"
              label="Confirm password"
              type="password"
              autoComplete="new-password"
            />
          ) : (
            <a href="#reset">Forgot password?</a>
          )}
          <button>
            {signup ? "Create account" : code ? "Save password" : "Sign in"}
          </button>
          <a href={code ? "#login" : "#signup"}>
            {code ? "Back to sign in" : "Create account"}
          </a>
        </form>
      </section>
    </main>
  );
}
function Board({ d, page, user }) {
  const [query, setQ] = state(""),
    [type, setT] = state("All"),
    [cat, setC] = state(""),
    [date, setD] = state("");
  const mine = page === "mine",
    dash = page === "dashboard";
  const items = d.items.filter(
    (x) =>
      (mine ? x.mine || x.claim : x.status === "Active" && !x.hidden) &&
      (type === "All" || x.kind === type) &&
      (!cat || x.category_id == cat) &&
      (!date || x.event_date === date) &&
      [
        x.title,
        x.description,
        x.color,
        row(d.locations, x.location_id)?.name,
        row(d.categories, x.category_id)?.name,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  function cards(arr) {
    return arr.length ? (
      <div className="cards">
        {arr.map((x) => {
          const Icon =
            { Bag: Backpack, Wallet, Book, Keys: KeyRound }[
              row(d.categories, x.category_id)?.name
            ] || Package;
          return (
            <a key={x.id} href={"#item/" + x.id}>
              <article>
                {x.photos?.length > 0 && (
                  <img
                    className="cover"
                    loading="lazy"
                    src={"/api/image/" + x.photos[0]}
                    alt=""
                  />
                )}
                <div className="flex justify-between items-center">
                  <i>
                    <Icon />
                  </i>
                  <b className={x.kind === "Lost" ? "lost" : ""}>
                    {x.hidden
                      ? "Hidden"
                      : x.status === "Active"
                        ? x.kind
                        : x.status}
                  </b>
                </div>
                <h3 className="mt-4">{x.title}</h3>
                <p>
                  {row(d.locations, x.location_id)?.name} · {x.event_date}
                </p>
                <small>
                  {x.mine
                    ? "My report"
                    : x.claim ||
                      (x.kind === "Lost"
                        ? "View details"
                        : x.submitted_at
                          ? "View pickup details"
                          : "Awaiting drop-off")}{" "}
                  <ArrowRight />
                </small>
              </article>
            </a>
          );
        })}
      </div>
    ) : (
      <p>No matching reports.</p>
    );
  }
  return (
    <>
      <div className="band board-header">
        <h2>
          {dash
            ? "Welcome back, " + user.full_name
            : mine
              ? "My reports & claims"
              : "Browse items"}
        </h2>
        <Actions />
      </div>
      {dash && d.matches.length > 0 && (
        <section className="guide mt-4">
          <h3>Possible matches</h3>
          <p>Suggestions only. Verify ownership in person.</p>
          {d.matches.map((m) => (
            <a
              className="line"
              key={m.lost_id + "-" + m.found_id}
              href={"#item/" + m.found_id}
            >
              {row(d.items, m.lost_id)?.title} →{" "}
              {row(d.items, m.found_id)?.title} · {m.score}/100
            </a>
          ))}
        </section>
      )}
      <div className="filters">
        <input
          aria-label="Search"
          placeholder="Search items or campus locations"
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="Category" onChange={(e) => setC(e.target.value)}>
          <option value="">All categories</option>
          {d.categories.map((c) => (
            <option value={c.id} key={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          aria-label="Event date"
          onChange={(e) => setD(e.target.value)}
        />
        <div className="status-filters">
          {["All", "Lost", "Found"].map((t) => (
            <button
              key={t}
              className={type === t ? "" : "alt"}
              aria-pressed={type === t}
              onClick={() => setT(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {dash
        ? ["Lost", "Found"]
            .filter((t) => type === "All" || type === t)
            .map((t) => (
              <section key={t} className="mb-8">
                <h3>Recently {t.toLowerCase()}</h3>
                {cards(items.filter((x) => x.kind === t).slice(0, 6))}
              </section>
            ))
        : cards(items)}
      {dash && (
        <a className="btn alt" href="#browse">
          Browse all items <ArrowRight />
        </a>
      )}
    </>
  );
}
function App() {
  const [page, route] = state(location.hash.slice(1) || "home"),
    [session, sessionSet] = state(null),
    [d, feed] = state(null),
    [notice, tell] = state(""),
    [busy, setBusy] = state(false);
  const [name, n] = page.split("/"),
    home = ["home", "how", "privacy"].includes(name);
  const user = session?.user;
  // Wait for the session check before showing any guest-only links.
  const homeUser = session ? session.user : notice ? null : undefined;
  const refresh = async () => {
    const s = await api("session");
    sessionSet(s);
    feed(s.user ? await api("feed") : null);
  };
  const reload = () => api("feed").then(feed);
  const run = async (fn) => {
    if (busy) return;
    setBusy(true);
    tell("");
    try {
      tell((await fn()) || "");
    } catch (e) {
      tell(e.message);
    } finally {
      setBusy(false);
    }
  };
  const send = async (path, data, target) => {
    if (session?.polling && data instanceof FormData) data = await prepareUpload(data);
    const out = await api(path, data);
    await reload();
    if (target) go(typeof target === "function" ? target(out) : target);
  };
  React.useEffect(() => {
    const expire = () => {
      feed(null);
      sessionSet((previous) => ({ ...previous, user: null }));
      go("home");
    };
    window.addEventListener("quest-expired", expire);
    window.onhashchange = () => route(location.hash.slice(1) || "home");
    refresh().catch(() =>
      tell("Cannot reach server. Check MySQL and restart the app."),
    );
  }, []);
  React.useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById(name)?.scrollIntoView();
  }, [page]);
  React.useEffect(() => {
    if (!user) return;
    const socket = session.polling ? null : io();
    let active = true, pending = false;
    const sync = async () => {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const next = await api("feed");
        if (active) feed(next);
      } catch {
        // A 401 already expires the session. Retry transient errors on the next poll.
      } finally {
        pending = false;
      }
    };
    socket?.on("refresh", sync);
    socket?.on("connect", sync);
    const timer = setInterval(sync, session.polling ? (name === "chat" ? 6000 : 20000) : 30000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("online", sync);
    return () => {
      active = false;
      socket?.disconnect();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("online", sync);
    };
  }, [user?.id, session?.polling, session?.polling && name === "chat"]);
  const props = {
    user,
    d: d ? { ...d, departments: session.departments } : null,
    run,
    send,
    tell,
    n: +n,
    x: row(d?.items || [], n),
    page: name,
  };
  function screen() {
    if (!user || !d) return <p>Loading…</p>;
    switch (name) {
      case "Lost":
      case "Found":
      case "edit":
        return <Report {...props} />;
      case "item":
        return <Detail {...props} />;
      case "messages":
      case "chat":
        return <Messages {...props} />;
      case "admin":
        return user.admin ? <Admin {...props} /> : back;
      case "offices":
        return (
          <>
            <h2>Collection offices</h2>
            <p>
              Confirm with staff before visiting. Sample entries are unverified.
            </p>
            <div className="cards">
              {d.offices
                .filter((o) => o.active)
                .map((o) => (
                  <Office key={o.id} office={o} />
                ))}
            </div>
          </>
        );
      case "alerts":
        return (
          <section className="panel">
            <h2>Notifications</h2>
            {!d.alerts.length && <p>No updates yet.</p>}
            {d.alerts.map((a) => (
              <a key={a.id} className="line" href={"#" + a.target}>
                {!a.seen && "● "}
                {a.body}
                <small>{a.created}</small>
              </a>
            ))}
            <button onClick={() => run(() => send("read", {}))}>
              Mark all read
            </button>
          </section>
        );
      case "profile":
        return (
          <form
            className="panel"
            onSubmit={(e) => {
              e.preventDefault();
              const b = Object.fromEntries(new FormData(e.target));
              run(async () => {
                await api("profile", b);
                await refresh();
                return "Profile saved.";
              });
            }}
          >
            <h2>My profile</h2>
            <p>
              {user.email} · {user.role} {user.roll_no}
            </p>
            <Field name="full_name" label="Name" value={user.full_name} />
            <Field name="phone" label="Phone (private)" value={user.phone} />
            <Field
              name="department_id"
              label="Department"
              list={session.departments}
              value={user.department_id}
            />
            <button>Save changes</button>
          </form>
        );
      default:
        return <Board {...props} />;
    }
  }
  return (
    <>
      {(notice || busy) && (
        <button className="notice" role="status" onClick={() => tell("")}>
          {busy ? "Please wait…" : notice + " ×"}
        </button>
      )}
      {!home && !user ? (
        session ? (
          <Auth
            key={page}
            mode={["signup", "reset"].includes(name) ? name : "login"}
            {...{ session, logo, run, refresh }}
          />
        ) : (
          <p>Loading…</p>
        )
      ) : (
        <main className="wrap">
          <Header
            page={name}
            user={homeUser}
            count={d?.alerts.filter((a) => !a.seen).length}
            exit={() =>
              run(async () => {
                await api("logout", {});
                window.dispatchEvent(new Event("quest-expired"));
              })
            }
          />
          {home ? (
            <Home user={homeUser} />
          ) : (
            <React.Fragment key={page}>{screen()}</React.Fragment>
          )}
          <footer>
            QUEST Finder · Campus Lost &amp; Found
            <span className="policy-links">
              <a href="/privacy">Privacy Policy</a>
              <a href="/terms">Terms of Service</a>
            </span>
            <span>Sikandar Ali · QUEST Nawabshah</span>
          </footer>
        </main>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
