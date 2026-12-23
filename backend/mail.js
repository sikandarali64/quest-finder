import nodemailer from "nodemailer";

export function createMailer(env) {
  const production = env.NODE_ENV === "production";
  if (env.MAIL_MODE === "gmail_api") {
    for (const key of ["MAIL_FROM", "GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"]) {
      if (!env[key]?.trim()) throw Error(`Set ${key} for Gmail API delivery.`);
    }
    return gmailMailer(env);
  }
  if (env.MAIL_MODE === "smtp") {
    if (production && (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS || !env.MAIL_FROM))
      throw Error("Configure production SMTP settings and MAIL_FROM.");
    return nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: +env.SMTP_PORT || 587,
      secure: +env.SMTP_PORT === 465,
      requireTLS: true,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    });
  }
  if (!production && (!env.MAIL_MODE || env.MAIL_MODE === "console")) return null;
  throw Error("Set MAIL_MODE to smtp or gmail_api.");
}

function gmailMailer(env) {
  const composer = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: "windows",
  });
  let cached, refreshing;

  async function refresh() {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({
        client_id: env.GMAIL_CLIENT_ID,
        client_secret: env.GMAIL_CLIENT_SECRET,
        refresh_token: env.GMAIL_REFRESH_TOKEN,
        grant_type: "refresh_token",
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw Error();
    }
    const { access_token, expires_in } = await response.json();
    if (typeof access_token !== "string" || !access_token.trim() ||
        !Number.isFinite(expires_in) || expires_in <= 0) throw Error();
    cached = { value: access_token, expiresAt: Date.now() + expires_in * 1000 };
    return cached;
  }

  function getToken() {
    if (cached && cached.expiresAt > Date.now() + 60000) return cached;
    // OTPs and alerts sent together share one refresh, including after a 401.
    refreshing ??= refresh().finally(() => { refreshing = null; });
    return refreshing;
  }

  return {
    async sendMail(mail) {
      try {
        const { message } = await composer.sendMail(mail);
        const body = JSON.stringify({ raw: message.toString("base64url") });
        for (let attempt = 0; attempt < 2; attempt++) {
          const token = await getToken();
          const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(15000),
            headers: {
              Authorization: `Bearer ${token.value}`,
              "Content-Type": "application/json",
            },
            body,
          });
          await response.body?.cancel();
          if (response.ok) return;
          // Only an explicit authentication rejection is safe to retry.
          if (response.status !== 401) break;
          if (cached === token) cached = null;
        }
      } catch {
        // Provider and network errors can contain credentials or message data.
      }
      throw Object.assign(Error("Gmail delivery failed."), { code: "GMAIL_DELIVERY_FAILED" });
    },
  };
}
