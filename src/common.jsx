import React from "react";
export const go = (p) => (location.hash = p);
export async function api(path, body) {
  const form = body instanceof FormData;
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: {
            "X-Quest": "1",
            ...(form ? {} : { "Content-Type": "application/json" }),
          },
          body: form ? body : JSON.stringify(body),
        }
      : {},
  );
  if (res.status === 401 && path !== "auth/login" && path !== "session") {
    window.dispatchEvent(new Event("quest-expired"));
  }
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Please try again.");
  return data;
}
export const row = (rows, n) => rows.find((a) => a.id === Number(n));
export function Field({
  label,
  name,
  type = "text",
  value,
  optional = false,
  list,
  empty,
  ...attrs
}) {
  const props = {
    name,
    required: !optional,
    defaultValue: value ?? "",
    ...attrs,
  };
  return (
    <label>
      {label}
      {list ? (
        <select {...props}>
          <option value="">{empty || "Select…"}</option>
          {list.map((o) => (
            <option key={o.id || o} value={o.id || o}>
              {o.name || o}
              {o.sample ? " · Sample" : ""}
            </option>
          ))}
        </select>
      ) : type === "area" ? (
        <textarea {...props} />
      ) : (
        <input type={type} {...props} />
      )}
    </label>
  );
}
export const back = <a href="#dashboard">← Dashboard</a>;
export function Photos({ ids }) {
  return ids?.length ? (
    <div className="photos">
      {ids.map((i) => (
        <a key={i} href={"/api/image/" + i} target="_blank" rel="noreferrer">
          <img src={"/api/image/" + i} alt="Item photo" />
        </a>
      ))}
    </div>
  ) : null;
}
export function Upload({ proof = false }) {
  const [urls, set] = React.useState([]);
  React.useEffect(
    () => () => urls.forEach((u) => URL.revokeObjectURL(u)),
    [urls],
  );
  return (
    <>
      <Field
        name={proof ? "proof" : "listing"}
        type="file"
        optional
        label={
          proof
            ? "Private proof photo (optional)"
            : "Listing photos (up to 3, optional)"
        }
        accept="image/jpeg,image/webp,image/png"
        multiple={!proof}
        onChange={(e) => {
          const files = [...e.target.files];
          const err =
            files.length > (proof ? 1 : 3) ||
            files.some((f) => f.size > 5242880);
          e.target.setCustomValidity(
            err ? "Check photo count and 5 MB limit." : "",
          );
          if (err) e.target.reportValidity();
          set(err ? [] : files.map((f) => URL.createObjectURL(f)));
        }}
      />
      <div className="photos">
        {urls.map((u) => (
          <img key={u} src={u} alt="Preview" />
        ))}
      </div>
    </>
  );
}
