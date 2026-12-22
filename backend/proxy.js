import { isIP } from "node:net";

// Express walks X-Forwarded-For from the nearest trusted hop outward.
function trustedProxies(value = "") {
  if (!value.trim()) return false;
  const entries = value.split(",").map((part) => part.trim());
  for (const entry of entries) {
    const [address, prefix, ...extra] = entry.split("/");
    const family = isIP(address);
    if (
      !family || address.includes("%") || extra.length ||
      (prefix !== undefined &&
        (!/^[1-9]\d{0,2}$/.test(prefix) || +prefix > (family === 4 ? 32 : 128)))
    ) {
      throw new Error("TRUSTED_PROXY_CIDRS requires explicit proxy IPs or nonzero CIDRs.");
    }
  }
  return entries;
}

export function configureProxy(app, env) {
  const proxies = trustedProxies(env.TRUSTED_PROXY_CIDRS);
  const header = (env.PROXY_IP_HEADER || "x-forwarded-for").trim().toLowerCase();
  if (!["x-forwarded-for", "x-real-ip"].includes(header) || (!proxies && header === "x-real-ip")) {
    throw new Error("Use X-Forwarded-For or configure trusted proxies before using X-Real-IP.");
  }
  app.set("trust proxy", proxies);
  if (header === "x-real-ip") {
    const trusted = app.get("trust proxy fn");
    app.use((req, res, next) => {
      // Single-hop mode. Ignore forwarded chains, including on a missing or invalid header.
      delete req.headers["x-forwarded-for"];
      const ip = req.get("X-Real-IP");
      if (trusted(req.socket.remoteAddress, 0) && isIP(ip) && !ip.includes("%"))
        req.headers["x-forwarded-for"] = ip;
      next();
    });
  }
}
