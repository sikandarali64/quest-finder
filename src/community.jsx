import React, { useState, useEffect } from "react";
import { api, back, row, Field } from "./common";
export function Compose({ x, chat, run, send, label }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = e.target;
        const body = f.elements.body.value;
        run(async () => {
          await send(
            "message",
            { body, chat: chat?.id, report: x?.id },
            (o) => "chat/" + o.id,
          );
          f.reset();
        });
      }}
    >
      <Field
        type="area"
        label={label}
        name="body"
        maxLength={1000}
        placeholder="Private message · Include the office and pickup time if known."
      />
      <button>Send private message</button>
    </form>
  );
}
export function Abuse({ x, chat, run, send }) {
  return (
    <details>
      <summary>Report abuse</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.target,
            reason = f.elements.reason.value;
          run(async () => {
            await send("abuse", { reason, chat: chat?.id, report: x?.id });
            f.reset();
            return "Complaint sent to admin.";
          });
        }}
      >
        <Field
          label="What happened?"
          name="reason"
          minLength={3}
          maxLength={500}
        />
        <button className="alt">Send complaint</button>
      </form>
    </details>
  );
}
export function Messages(props) {
  const { d, n, run, send, page } = props,
    [msgs, set] = useState([]);
  const chat = row(d.chats, n);
  useEffect(() => {
    if (chat)
      api("chat/" + n)
        .then((a) => set(a.messages))
        .catch((e) => props.tell(e.message));
  }, [n, chat?.last_id, chat?.message_count]);
  if (page === "messages" || !chat)
    return (
      <section className="panel">
        <h2>My messages</h2>
        {!d.chats.length && (
          <p>Start a private conversation from an item report.</p>
        )}
        {d.chats.map((c) => (
          <a className="line" key={c.id} href={"#chat/" + c.id}>
            {c.title} · Conversation #{c.id} →
          </a>
        ))}
      </section>
    );
  const blocked = d.blocks.some((b) => b.blocked_id === chat.peer);
  return (
    <section className="panel">
      <a href="#messages">← Messages</a>
      <h2>{chat.title}</h2>
      <a href={"#item/" + chat.report_id}>Open report #{chat.report_id}</a>
      <div
        className="thread"
        ref={(el) => {
          if (el) el.scrollTop = el.scrollHeight;
        }}
      >
        {msgs.map((m) => (
          <div key={m.id} className={m.mine ? "sent" : "reply"}>
            <small>
              {m.mine ? "You" : "QUEST member"} · {m.created}
            </small>
            {m.body}
          </div>
        ))}
      </div>
      {chat.read_only ? (
        <p>This conversation is read-only.</p>
      ) : (
        !blocked && <Compose {...props} chat={chat} label="Reply" />
      )}
      <button
        className="alt"
        onClick={() => run(() => send("block", { chat: n, block: !blocked }))}
      >
        {blocked ? "Unblock" : "Block"} user
      </button>
      <Abuse {...props} chat={chat} />
    </section>
  );
}
