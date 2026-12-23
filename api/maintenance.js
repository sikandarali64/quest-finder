import { handleSchedule } from "@vercel/schedules";
import { env, sql } from "../backend/db.js";
import { maintenance } from "../backend/reports.js";

export const POST = handleSchedule(async () => {
  // Always expire temporary data. Changing report status is opt-in on Vercel.
  await sql("DELETE FROM quest_uploads WHERE expires<=NOW()");
  await sql("DELETE FROM quest_rate_limits WHERE expires<=NOW()");
  if (env.VERCEL_ENV === "production" && env.RUN_MAINTENANCE === "true")
    await maintenance();
});
