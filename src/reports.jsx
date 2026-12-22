import React, { useState } from "react";
import { Field, row, Photos, Upload, back } from "./common";
import { MapPin, ShieldCheck } from "lucide-react";
import { Compose, Abuse } from "./community";
export function Office({ office: o }) {
  return o ? (
    <article>
      <h3>
        <MapPin />
        {o.name}
      </h3>
      {!!o.sample && <p>Sample office · not confirmed by QUEST</p>}
      <p>
        {o.building || "Building not confirmed"} ·{" "}
        {o.hours || "Hours not confirmed"}
      </p>
      <p>{o.contact || "Contact not confirmed"}</p>
      <p>{o.instructions}</p>
      {!o.active && <b>Inactive</b>}
    </article>
  ) : null;
}
export function Report({ x, d, page, run, send }) {
  const [cat, setCat] = useState(x?.category_id),
    [received, setReceived] = useState(!!x?.submitted_at);
  const category = row(d.categories, cat),
    kind = x?.kind || page,
    found = kind === "Found";
  if (page === "edit" && (!x?.mine || x.status !== "Active" || x.hidden))
    return back;
  const restricted = ["Student ID", "Bank card", "Keys"].includes(
    category?.name,
  );
  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.target);
        data.set("kind", kind);
        if (x) data.set("id", x.id);
        if (received) data.set("received", "yes");
        if (x?.submitted_at) data.set("office_id", x.office_id);
        run(() => send("report", data, (o) => "item/" + o.id));
      }}
    >
      {back}
      <h2>{x ? "Edit report" : "Report a " + kind.toLowerCase() + " item"}</h2>
      {found && (
        <div className="guide">
          <h3>
            <ShieldCheck />
            Before you hand it in
          </h3>
          <ol>
            <li>Choose a designated office that agrees to accept the item.</li>
            <li>
              Tell staff you reported it on QUEST Finder. Ask them to verify
              ownership before handing it over.
            </li>
            <li>
              Keep identifying marks private. Confirm only after staff receive
              the item.
            </li>
          </ol>
        </div>
      )}
      <Field
        name="title"
        label="Item name"
        value={x?.title}
        maxLength={80}
        placeholder="e.g. Black backpack"
      />
      <div className="pair">
        <Field
          name="category_id"
          label="Category"
          list={d.categories}
          value={cat}
          onChange={(e) => setCat(e.target.value)}
        />
        <Field
          name="color"
          label="Color (if applicable)"
          optional
          value={x?.color}
          maxLength={40}
        />
      </div>
      {category && <div className="guide">{category.guide}</div>}
      <Field
        name="location_id"
        list={d.locations}
        label={found ? "Found at" : "Last known location"}
        value={x?.location_id}
      />
      <div className="pair">
        <Field
          name="event_date"
          label={"Date " + kind.toLowerCase()}
          type="date"
          value={x?.event_date}
          max={new Date().toLocaleDateString("sv-SE", {
            timeZone: "Asia/Karachi",
          })}
        />
        <Field
          name="event_time"
          type="time"
          label="Approximate time"
          value={x?.event_time.slice(0, 5)}
        />
      </div>
      <Field
        type="area"
        name="description"
        label="Description for verified users"
        value={x?.description}
        minLength={3}
        maxLength={600}
        placeholder="General details only. No phone numbers, IDs or secret marks."
      />
      <p>
        No personal documents, cards, serial numbers or private contents in
        photos. JPG, PNG or WebP · 5 MB each.
      </p>
      <Photos ids={x?.photos} />
      {!restricted && !(x?.photos?.length >= 3) && <Upload />}
      {restricted && <small>Listing photos disabled for this category.</small>}
      <Field
        name="private_detail"
        label="Identifying details (only you)"
        optional={found}
        type="area"
        value={x?.private_detail}
        maxLength={500}
        placeholder="e.g. a small tear inside the left pocket"
      />
      {!found && !x?.proof_image && <Upload proof />}
      {found && (
        <>
          <Field
            name="office_id"
            label="Collection office"
            list={d.offices.filter((o) => o.active || o.id === x?.office_id)}
            value={x?.office_id}
            disabled={!!x?.submitted_at}
            onChange={() => setReceived(false)}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={received}
              disabled={!!x?.submitted_at}
              onChange={(e) => setReceived(e.target.checked)}
            />
            I handed this item to the receiving officer.
          </label>
          {received ? (
            <>
              <Field
                name="pickup"
                label="Collection time (optional)"
                optional
                value={x?.pickup}
                placeholder="Monday after the break"
              />
              <Field
                name="instructions"
                label="Collection instructions"
                value={x?.instructions}
                maxLength={350}
                placeholder="e.g. Ask at reception and bring proof"
              />
            </>
          ) : (
            <p>
              Office details stay hidden until you confirm drop-off in My
              reports.
            </p>
          )}
        </>
      )}
      <button>{x ? "Save changes" : "Save report"}</button>
    </form>
  );
}
export function Detail(props) {
  const { x, d, run, send } = props;
  if (!x)
    return (
      <section className="panel">{back}This report is unavailable.</section>
    );
  const found = x.kind === "Found",
    claim = d.claims.find((c) => c.report_id === x.id);
  const status = (action, label) => (
    <button
      className={action === "Archived" ? "alt" : ""}
      onClick={() => {
        if (
          confirm(
            label + "? Only confirm an actual return as recovered or returned.",
          )
        )
          run(() => send("report/" + x.id + "/status", { status: action }));
      }}
    >
      {label}
    </button>
  );
  const claimAction = (state, label) => (
    <button
      className="alt"
      onClick={() => {
        if (confirm(label + "? This updates only your claim."))
          run(() => send("report/" + x.id + "/claim", { state }));
      }}
    >
      {label}
    </button>
  );
  return (
    <section className="panel">
      {back}
      <small>
        #{x.id} · {x.kind} · {x.hidden ? "Hidden by moderator" : x.status}
      </small>
      <h2>{x.title}</h2>
      <p>
        {x.color} · {row(d.locations, x.location_id)?.name} · {x.event_date} at{" "}
        {x.event_time.slice(0, 5)}
      </p>
      <Photos ids={x.photos} />
      <p>{x.description}</p>
      {!!x.mine && (
        <div className="guide">
          <h3>Only you</h3>
          <p>{x.private_detail}</p>
          {x.proof_image && <Photos ids={[x.proof_image]} />}
        </div>
      )}
      {found &&
        (x.submitted_at ? (
          <>
            <div className="guide">
              <h3>Drop-off reported by finder</h3>
              <p>
                No independent office confirmation. Check availability before
                travelling.
              </p>
              <p>
                {x.pickup} {x.instructions}
              </p>
            </div>
            <Office office={row(d.offices, x.office_id)} />
          </>
        ) : (
          <p>Awaiting drop-off. Please wait before travelling.</p>
        ))}
      {x.hidden ? null : x.status !== "Active" ? (
        <>
          {!!x.mine &&
            x.status === "Archived" &&
            status("Active", "Reopen report")}
          <p>Saved in My reports.</p>
        </>
      ) : x.mine ? (
        <>
          <a className="btn" href={"#edit/" + x.id}>
            {found && !x.submitted_at
              ? "Confirm drop-off or edit"
              : "Edit report"}
          </a>
          {found
            ? status("Returned", "Mark as returned to owner")
            : status("Recovered", "Mark as recovered")}
          {status("Archived", "Archive report")}
        </>
      ) : (
        <>
          <Compose
            {...props}
            label={found ? "Contact finder" : "I Found Your Item"}
          />
          {found && x.submitted_at && (
            <>
              <h3>Verify at the office</h3>
              <p>
                Bring proof. {row(d.categories, x.category_id)?.guide} Your
                private notes and proof are visible only to you. Show them in
                person.
              </p>
              {claim && (
                <div className="guide">
                  Your claim · {claim.state}
                  <p>{claim.proof}</p>
                  {claim.photo && <Photos ids={[claim.photo]} />}
                </div>
              )}
              {claim?.state === "Requested" ? (
                <>
                  {claimAction("Collected", "I received my item")}
                  {claimAction("Unavailable", "Item not available")}
                  {claimAction("Withdrawn", "Withdraw claim")}
                </>
              ) : (
                claim?.state !== "Collected" && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.target);
                      f.set("state", "Requested");
                      run(() => send("report/" + x.id + "/claim", f));
                    }}
                  >
                    <Field
                      name="proof_text"
                      label="Private ownership details"
                      type="area"
                      minLength={3}
                      maxLength={500}
                    />
                    {!claim?.photo && <Upload proof />}
                    <button>Save claim and notify finder</button>
                  </form>
                )
              )}
            </>
          )}
          <Abuse {...props} />
        </>
      )}
    </section>
  );
}
