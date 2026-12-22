import React, { useEffect, useState } from "react";
import {
  Users, ClipboardList, Building2, Flag, History, ChevronDown, RefreshCw,
} from "lucide-react";
import { api, back, Field, row } from "./common";
import "./admin.css";

function Overview({ data }) {
  const { summary: s, recovery: r, stats } = data;
  const cards = [
    [Users, "Users", data.users.length, s.activeUsers + " active"],
    [ClipboardList, "Active listings", s.activeReports, s.hiddenReports + " hidden overall"],
    [Building2, "Active offices", s.activeOffices, data.offices.length + " total"],
    [Flag, "Open complaints", s.openComplaints, data.complaints.length + " total"],
  ];
  const count = (kind, status) => stats.find((a) => a.kind === kind && a.status === status)?.total ?? 0;
  return (
    <>
      <div className="admin-cards">
        {cards.map(([Icon, label, n, detail]) => (
          <article key={label}>
            <h3><Icon />{label}</h3>
            <strong>{n}</strong>
            <small>{detail}</small>
          </article>
        ))}
      </div>
      <div className="admin-overview">
        <article>
          <h3>Report totals</h3>
          <table>
            <thead><tr><th>Reports</th><th>Active</th><th>Closed</th><th>Archived</th></tr></thead>
            <tbody>
              {["Lost", "Found"].map((kind) => (
                <tr key={kind}>
                  <th scope="row">{kind}</th>
                  <td>{count(kind, "Active")}</td>
                  <td>{count(kind, kind === "Lost" ? "Recovered" : "Returned")}</td>
                  <td>{count(kind, "Archived")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <small>Includes hidden reports. Closed means recovered or returned.</small>
        </article>
        <article className="admin-recovery">
          <h3>Recovery statistics</h3>
          <strong>{r.percent === null ? "No lost reports yet" : r.percent + "% recovered"}</strong>
          <progress aria-label="Lost reports recovered" value={r.recovered} max={r.lost || 1} />
          <p>
            {r.recovered} of {r.lost} lost {r.lost === 1 ? "item" : "items"} recovered
            {" · "}{r.returned} found {r.returned === 1 ? "item" : "items"} returned
          </p>
          <small>Hidden reports are excluded from these figures.</small>
        </article>
      </div>
    </>
  );
}

function Section({ title, icon: Icon, count, children }) {
  return (
    <details>
      <summary>
        <Icon />{title}<b>{count}</b><ChevronDown aria-hidden="true" />
      </summary>
      <div className="admin-content">{children}</div>
    </details>
  );
}

function Records({ items, label, text, children }) {
  const [query, setQuery] = useState("");
  const matches = items.filter((item) =>
    text(item).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <>
      {!!items.length && (
        <input
          type="search"
          aria-label={"Search " + label}
          placeholder={"Search " + label}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {!matches.length && <p>{items.length ? "No matching records." : "No " + label + " yet."}</p>}
      {matches.map((item) => <div className="admin-row" key={item.id}>{children(item)}</div>)}
    </>
  );
}

function OfficeEditor({ offices, departments, run, send }) {
  const [selected, select] = useState("");
  const office = row(offices, selected);
  const save = (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    run(async () => {
      await send("admin", { ...values, action: "office", id: office?.id });
      form.reset();
      select("");
      return "Office saved.";
    });
  };
  return (
    <>
      <label>
        Edit office
        <select value={selected} onChange={(e) => select(e.target.value)}>
          <option value="">Add office</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}{!o.active ? " · Inactive" : ""}{o.sample ? " · Sample" : ""}
            </option>
          ))}
        </select>
      </label>
      <form key={office?.id || "new"} onSubmit={save}>
        <div className="pair">
          <Field name="name" label="Office name" value={office?.name} minLength={2} maxLength={120} />
          <Field name="department_id" label="Department" optional list={departments} value={office?.department_id} />
          <Field name="building" label="Building" optional value={office?.building} maxLength={120} />
          <Field name="contact" label="Official contact" optional value={office?.contact} maxLength={90} />
          <Field name="hours" label="Opening hours" optional value={office?.hours} maxLength={100} />
          <Field name="instructions" label="Instructions" optional value={office?.instructions} maxLength={350} />
        </div>
        <div className="pair">
          {["active", "sample"].map((key) => (
            <label key={key} className="check">
              <input type="checkbox" name={key} defaultChecked={office ? !!office[key] : true} />
              {key === "active" ? "Active" : "Sample office"}
            </label>
          ))}
        </div>
        <small>Confirmed offices require a building, official contact and opening hours.</small>
        <button>Save office</button>
      </form>
    </>
  );
}

export function Admin({ d, run, send }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [refresh, reload] = useState(0);
  useEffect(() => {
    let current = true;
    api("admin").then((result) => {
      if (current) {
        setData(result);
        setError("");
      }
    }).catch((e) => {
      if (current) {
        setData(null);
        setError(e.message);
      }
    });
    return () => { current = false; };
  }, [d.items, refresh]);

  const actionButton = (label, target, payload, message) => (
    <button className="alt" onClick={() => {
      if (confirm(label + " " + target + "?"))
        run(async () => {
          await send("admin", payload);
          return message;
        });
    }}>{label}</button>
  );
  return (
    <section className="admin-page">
      {back}
      <div className="admin-heading">
        <h2>Administration</h2>
        <button className="alt" onClick={() => reload((n) => n + 1)}><RefreshCw />Refresh</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading administration…</p>}
      {data && (
        <>
          <Overview data={data} />
          <Section title="Users" icon={Users} count={data.users.length}>
            <Records items={data.users} label="users" text={(u) => [u.id,u.full_name,u.email,u.role].join(" ")}>
              {(u) => (
                <>
                  <div>
                    <strong>#{u.id} {u.full_name}</strong>
                    <p>{u.email} · {u.role} · {u.verified ? "Verified" : "Unverified"}</p>
                    <small>{u.active ? "Active" : "Suspended"}</small>
                  </div>
                  {u.admin ? <b>Admin</b> : actionButton(
                    u.active ? "Suspend" : "Activate", u.email,
                    { action: "user", id: u.id, active: !u.active },
                    u.active ? "User suspended." : "User activated.",
                  )}
                </>
              )}
            </Records>
          </Section>
          <Section title="Moderate listings" icon={ClipboardList} count={data.reports.length}>
            <Records items={data.reports} label="reports" text={(a) =>
              [a.id,a.title,a.kind,a.status,a.hidden ? "hidden" : "visible"].join(" ")}>
              {(a) => (
                <>
                  <div>
                    <strong>#{a.id} {a.title}</strong>
                    <p>{a.description}</p>
                    <small>{a.kind} · {a.status} · By #{a.user_id} · {a.hidden ? "Hidden" : "Visible"}</small>
                  </div>
                  {actionButton(a.hidden ? "Restore" : "Hide", "report #" + a.id,
                    { action: "report", id: a.id, hidden: !a.hidden },
                    a.hidden ? "Report restored." : "Report hidden.",
                  )}
                </>
              )}
            </Records>
          </Section>
          <Section title="Collection offices" icon={Building2} count={data.offices.length}>
            <OfficeEditor offices={data.offices} departments={d.departments} run={run} send={send} />
          </Section>
          <Section title="Abuse complaints" icon={Flag} count={data.complaints.length}>
            <Records items={data.complaints} label="complaints" text={(a) =>
              [a.id,a.report_id,a.title,a.reason,a.resolved ? "resolved" : "open"].join(" ")}>
              {(a) => (
                <>
                  <div>
                    <strong>Report #{a.report_id} · {a.title}</strong>
                    <p>{a.reason}</p>
                    <small>Complaint #{a.id} · By #{a.user_id} {a.conversation_id ? "· Chat #" + a.conversation_id : ""} · {a.created}</small>
                  </div>
                  {a.resolved ? <b>Resolved</b> : actionButton("Resolve", "complaint #" + a.id,
                    { action: "resolve", id: a.id }, "Complaint resolved.",
                  )}
                </>
              )}
            </Records>
          </Section>
          <Section title="Activity log" icon={History} count={data.logs.length}>
            <small>Latest 100 events</small>
            <Records items={data.logs} label="events" text={(l) => [l.created,l.user_id,l.event].join(" ")}>
              {(l) => (
                <div>
                  <strong>{l.event}</strong>
                  <small>{l.created} · {l.user_id ? "User #" + l.user_id : "System"}</small>
                </div>
              )}
            </Records>
          </Section>
        </>
      )}
    </section>
  );
}
