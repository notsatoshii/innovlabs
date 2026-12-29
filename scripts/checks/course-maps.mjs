// Every track's level map (and an academy owner's) as an ordinary member (no grant): all twelve levels
// must open, name themselves and list their missions; none may look empty.
//   PLAYWRIGHT_CORE=<path> CHECK_BASE=<site> node scripts/checks/course-maps.mjs [out-dir]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? "playwright-core");
const BASE = process.env.CHECK_BASE ?? "http://localhost:3000";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2]]));
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const TRACKS = (process.env.TRACKS ?? "docs_admin,research_planning,data_numbers,sales_customer,content_marketing,management_coordination,hagwon").split(",");
let bad = 0;
await Promise.all(TRACKS.map(async (track) => {
  const tag = `maps-${track.replace(/_.*/, "")}`;
  const s = (m) => execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/test-session.ts", m, "--tag", tag], { encoding: "utf8" });
  const js = s("learner").split("\n").filter((l) => !l.startsWith("//")).join("\n");
  const ctx = await chromium.launchPersistentContext(join(homedir(), ".cache/claude-chrome/course-maps", track), { channel: "chrome", headless: true, viewport: { width: 375, height: 812 }, locale: "ko-KR" });
  try {
    await ctx.clearCookies();
    const page = ctx.pages()[0];
    await page.goto(`${BASE}/login`);
    await page.evaluate((j) => { localStorage.clear(); (0, eval)(j); }, js);
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) throw error;
    const id = data.users.find((u) => u.email === `phase1a-learner+${tag}@innovlabs.test`)?.id;
    const up = await admin.from("user_profile").update(track === "hagwon" ? { path: "hagwon", track: null } : { track }).eq("user_id", id).select("user_id");
    if (up.error || up.data.length !== 1) throw new Error(`${track}: ${up.error?.message ?? "no profile"}`);
    const line = [];
    let slowest = 0;
    for (let n = 1; n <= 12; n++) {
      await page.goto(`${BASE}/app/course?level=${n}`, { waitUntil: "load", timeout: 30000 });
      // Seen by a person, not only present in the streamed HTML behind the loading boxes.
      const t0 = Date.now();
      const seen = await page.locator(".c-node").first().waitFor({ state: "visible", timeout: 8000 }).then(() => true, () => false);
      slowest = Math.max(slowest, Date.now() - t0);
      const r = await page.evaluate(() => ({ t: document.querySelector("h1")?.textContent, n: document.querySelectorAll(".c-node").length, wide: document.documentElement.scrollWidth > innerWidth + 1 }));
      const ok = seen && r.t?.includes(`레벨 ${n}`) && r.n >= 5 && !r.wide;
      if (!ok) bad++;
      line.push(`${ok ? "" : "BAD "}${n}:${r.n}${ok ? "" : ` ${r.t}`}`);
      if (process.argv[2] && n === 4) await page.screenshot({ path: join(process.argv[2], `map-${track}.png`), fullPage: true });
    }
    console.log(track, line.join(" "), `(longest loading screen ${slowest} ms)`);
  } catch (e) { bad++; console.log("BAD", track, String(e).split("\n")[0]); } finally { await ctx.close(); s("cleanup"); }
}));
console.log(bad ? `${bad} problem(s)` : "all maps full");
process.exit(bad ? 1 : 0);
