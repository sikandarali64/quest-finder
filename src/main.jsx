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
} from "lucide-react";
import "@fontsource-variable/dm-sans/index.css";
import "./style.css";
import photo from "./library.webp";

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
const icons = [Wallet, Backpack, Calculator, Headphones, Book, KeyRound];
const seed = [
  "Brown wallet",
  "Black backpack",
  "Scientific calculator",
  "Wireless headphones",
  "DBMS notebook",
  "Key ring",
].map((name, i) => ({
  id: i,
  name,
  place: [
    "Central Library",
    "CSE Department",
    "Main Cafeteria",
    "Auditorium",
    "Central Library",
    "Main Gate",
  ][i],
  category: [
    "Accessories",
    "Bags",
    "Electronics",
    "Electronics",
    "Books",
    "Accessories",
  ][i],
  type: i % 2 ? "Lost" : "Found",
  date: "2026-12-" + (16 - i),
  details: [
    "A leather wallet near the reading area.",
    "Last seen near the first floor labs.",
    "Left on a table by the window.",
    "Over-ear headphones in a grey case.",
    "Blue spiral notebook with handwritten notes.",
    "Two keys on a metal ring.",
  ][i],
}));
const categories = [
  "Accessories",
  "Bags",
  "Electronics",
  "Books",
  "Documents",
  "Other",
];
function Header({ user, exit }) {
  const [open, toggle] = state(false);
  return (
    <header>
      {logo}
      <nav className={open ? "open" : ""} onClick={() => toggle(false)}>
        {user ? (
          <>
            <a href="#dashboard">Dashboard</a>
            <a href="#browse">Browse items</a>
            <a href="#mine">My reports</a>
          </>
        ) : (
          <>
            <a href="#home">Home</a>
            <a href="#browse">Browse items</a>
            <a href="#how">How it works</a>
            <a href="#privacy">Privacy & safety</a>
          </>
        )}
      </nav>
      <div className="flex gap-2 items-center">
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
          aria-label="Menu"
          aria-expanded={open}
          className="mobile"
          onClick={() => toggle(!open)}
        >
          <Menu />
        </button>
      </div>
    </header>
  );
}
function Home() {
  return (
    <>
      <section className="hero">
        <img src={photo} alt="QUEST Central Library" />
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
          <small>
            <LockKeyhole size={14} /> Sign in with your QUEST email to get
            started.
          </small>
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
        <a className="btn" href="#signup">
          Join QUEST Finder <ArrowRight />
        </a>
      </section>
    </>
  );
}
function Actions() {
  return (
    <div className="flex gap-3 flex-wrap my-5">
      <a className="btn" href="#Lost">
        <Search />I lost an item
      </a>
      <a className="btn alt" href="#Found">
        <HandHeart />I found an item
      </a>
    </div>
  );
}
function Auth({ signup, enter }) {
  return (
    <main className="auth">
      <aside>
        {logo}
        <h1>
          Bring lost things
          <br />
          back home.
        </h1>
        <p>A shared lost and found for QUEST students, faculty and staff.</p>
        <article>
          <h3>
            <ShieldCheck />
            University-only access
          </h3>
          <p>
            Use your official @quest.edu.pk address. Keep one identifying detail
            private for ownership checks.
          </p>
        </article>
      </aside>
      <section>
        <a href="#home">← Back to homepage</a>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            let f = e.target.elements;
            if (signup && f.pass.value !== f.confirmation.value)
              return alert("Passwords must match.");
            enter(f.fullname?.value.trim() || f.email.value.split("@")[0]);
          }}
        >
          <h2>{signup ? "Create your account" : "Welcome back"}</h2>
          <p>Frontend demo only. Use sample details and a test password.</p>
          {signup && (
            <label>
              Full name
              <input required name="fullname" placeholder="Your name" />
            </label>
          )}
          <label>
            University email
            <input
              type="email"
              name="email"
              required
              pattern="[^@ ]+@quest[.]edu[.]pk"
              title="Use an @quest.edu.pk email"
              placeholder="demo@quest.edu.pk"
            />
          </label>
          {signup && (
            <label>
              Role
              <select>
                <option>Student</option>
                <option>Faculty</option>
                <option>Staff</option>
              </select>
            </label>
          )}
          <label>
            Password
            <input
              required
              name="pass"
              autoComplete="new-password"
              type="password"
              minLength="8"
              placeholder="At least 8 characters"
            />
          </label>
          {signup && (
            <label>
              Confirm password
              <input
                required
                name="confirmation"
                type="password"
                autoComplete="new-password"
              />
            </label>
          )}
          <button>{signup ? "Create demo account" : "Sign in"}</button>
          <button
            type="button"
            className="alt"
            onClick={() => enter("Sikandar")}
          >
            Try demo <ArrowRight />
          </button>
          <p>
            {signup ? "Already registered? " : "New to QUEST Finder? "}
            <a href={signup ? "#login" : "#signup"}>
              {signup ? "Sign in" : "Create account"}
            </a>
          </p>
        </form>
      </section>
    </main>
  );
}
function Report({ type, save }) {
  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        save({
          ...Object.fromEntries(new FormData(e.target)),
          type,
          id: Date.now(),
          mine: true,
        });
      }}
    >
      <a href="#dashboard">← Dashboard</a>
      <h2>Report a {type.toLowerCase()} item</h2>
      <label>
        Item name
        <input
          name="name"
          required
          maxLength="60"
          placeholder="e.g. Blue water bottle"
        />
      </label>
      <label>
        Category
        <select name="category">
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Campus location
        <input name="place" required placeholder="Building or landmark" />
      </label>
      <label>
        Date {type.toLowerCase()}
        <input
          type="date"
          name="date"
          required
          max={new Date().toLocaleDateString("sv-SE")}
        />
      </label>
      <label>
        Description
        <textarea
          required
          name="details"
          placeholder="Leave out private details and contact information."
        />
      </label>
      <button>Save report</button>
    </form>
  );
}
function Board({ items, page, user }) {
  const [q, query] = state(""),
    [type, set] = state("All"),
    [cat, filter] = state("");
  const list = items.filter(
    (x) =>
      (page !== "mine" || x.mine || x.claim) &&
      (type === "All" || x.type === type) &&
      (!cat || cat === x.category) &&
      (x.name + " " + x.place).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <div className="band">
        <h2>
          {page === "dashboard"
            ? "Welcome back, " + user
            : page === "mine"
              ? "My reports & claims"
              : "Browse items"}
        </h2>
        <Actions />
      </div>
      <div className="filters">
        <input
          aria-label="Search"
          placeholder="Search items or campus locations"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
        <select aria-label="Category" onChange={(e) => filter(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <div className="status-filters" role="group" aria-label="Item status">
          {["All", "Lost", "Found"].map((t) => (
            <button
              key={t}
              className={t === type ? "" : "alt"}
              aria-pressed={t === type}
              onClick={() => set(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="cards">
        {list.map((x) => {
          let Icon = icons[x.id] || Package;
          return (
            <a key={x.id} href={"#item/" + x.id}>
              <article>
                <div className="flex justify-between items-center">
                  <i>
                    <Icon />
                  </i>
                  <b className={x.type === "Lost" ? "lost" : ""}>
                    {x.closed
                      ? "Returned"
                      : x.claim
                        ? "Pending review"
                        : x.type}
                  </b>
                </div>
                <h3 className="mt-4">{x.name}</h3>
                <p>
                  {x.place} · {x.date}
                </p>
                <small>
                  View details <ArrowRight />
                </small>
              </article>
            </a>
          );
        })}
      </div>
      {!list.length && (
        <p>No matching reports. Try another search or add an item.</p>
      )}
    </>
  );
}
function App() {
  const [page, route] = state(location.hash.slice(1) || "home"),
    [user, login] = state(""),
    [items, update] = state(seed);
  React.useEffect(() => {
    window.onhashchange = () => route(location.hash.slice(1) || "home");
  }, []);
  React.useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById(page)?.scrollIntoView();
  }, [page]);
  const home = ["home", "how", "privacy"].includes(page);
  if (!home && (!user || ["login", "signup"].includes(page)))
    return (
      <Auth
        key={page}
        signup={page === "signup"}
        enter={(name) => {
          login(name);
          go(["login", "signup"].includes(page) ? "dashboard" : page);
        }}
      />
    );
  const x = items.find((v) => page === "item/" + v.id);
  function change(data) {
    update(items.map((v) => (v === x ? { ...v, ...data } : v)));
  }
  return (
    <main className="wrap">
      <Header
        user={user}
        exit={() => {
          update(seed);
          login("");
          go("home");
        }}
      />
      {home ? (
        <Home />
      ) : (
        <>
          <p className="mb-4">
            Demo session · Sample data only. Refreshing or signing out clears
            changes.
          </p>
          {["Lost", "Found"].includes(page) ? (
            <Report
              key={page}
              type={page}
              save={(item) => {
                update([item, ...items]);
                go("mine");
              }}
            />
          ) : x ? (
            <section className="panel">
              <a href="#dashboard">← Dashboard</a>
              <h2>{x.name}</h2>
              <p>
                {x.type} · {x.place} · {x.date}
              </p>
              <p>{x.details}</p>
              {x.closed ? (
                <h3>Returned to owner</h3>
              ) : x.mine ? (
                <button onClick={() => change({ closed: true })}>
                  Mark as returned
                </button>
              ) : x.claim ? (
                <>
                  <h3>Pending review</h3>
                  <button
                    className="alt"
                    onClick={() => change({ claim: false })}
                  >
                    Withdraw request
                  </button>
                </>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    change({ claim: true });
                  }}
                >
                  <label>
                    {x.type === "Found"
                      ? "Describe a detail only the owner would know"
                      : "Where did you see this item?"}
                    <textarea
                      required
                      minLength="5"
                      placeholder="Sample details only"
                    />
                  </label>
                  <button>
                    {x.type === "Found" ? "Submit claim" : "Report a sighting"}
                  </button>
                </form>
              )}
            </section>
          ) : (
            <Board key={page} {...{ items, page, user }} />
          )}
        </>
      )}
      <footer>
        QUEST Finder · Campus Lost &amp; Found
        <span>Student project · QUEST Nawabshah</span>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")).render(<App />);
