// A learner that plays whole levels in a real browser at phone size, answering
// from the mission files, and reports what a person would trip over: a step
// that cannot be finished, a page wider than the phone, a browser error, a
// mission whose full XP cannot be reached.
//
//   COURSE_CONTENT_PREVIEW_DIR=<dir> npm run dev -- -p 3005        (one shell)
//   PLAYWRIGHT_CORE=<path> COURSE_CONTENT_PREVIEW_DIR=<dir> \
//     node scripts/checks/course-play.mjs <out-dir> spine0:2,spine0:3 [tag]
//
// <dir> holds <course>/L<level>/<id>.json. Uses one throwaway account of
// scripts/test-session.ts per run (the tag) and deletes it at the end.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? "playwright-core");
const [out, list, tag = `play${Date.now().toString(36)}`] = process.argv.slice(2);
const BASE = process.env.CHECK_BASE ?? "http://localhost:3005";
const DIR = process.env.COURSE_CONTENT_PREVIEW_DIR;
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8").split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2]]),
);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const session = (mode) => execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/test-session.ts", mode, "--tag", tag], { encoding: "utf8" });
const missionsOf = (course, level) => {
  const dir = join(DIR, course === "CON" ? "CONTENT" : course, `L${level}`);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")))
    .filter((m) => m.kind !== "skip_test").sort((a, b) => a.ord - b.ord);
};
const squash = (s) => s.replace(/\*\*/g, "").replace(/\s+/g, "");
const interactions = (blocks) => blocks.flatMap((b) => (b.t === "i" ? [b.i] : b.t === "fallback" ? interactions(b.blocks) : []));
let problems = 0, played = 0;
const problem = (id, text) => { problems++; console.log(`PROBLEM ${id}: ${text}`); };

/** Click the button whose text is exactly this label (whitespace aside). */
async function press(scope, label, options = {}) {
  const buttons = scope.locator("button:not([disabled])");
  const texts = await buttons.allInnerTexts();
  const want = squash(label);
  let k = texts.findIndex((t) => squash(t) === want);
  if (k < 0 && options.loose) k = texts.findIndex((t) => squash(t).includes(want));
  if (k < 0) return false;
  await buttons.nth(k).click();
  return true;
}

async function play(page, i, box) {
  switch (i.type) {
    case "I6": return press(box, i.options.find((o) => o.v === i.answer).label);
    case "I7": {
      const want = i.answer === undefined ? i.options.filter((o) => !o.hold).slice(0, i.pick ?? 1).map((o) => o.v) : [i.answer].flat();
      for (const v of want) if (!(await press(box, i.options.find((o) => o.v === v).label))) return false;
      return true;
    }
    case "I2": return press(box, i.docs.find((d) => d.v === i.answer).label);
    case "I3": {
      const spans = box.locator(".c-doc [role=button]");
      const texts = await spans.allInnerTexts();
      const t = squash(i.target);
      const clean = (s) => squash(s).replaceAll("|", "");
      const k = texts.findIndex((x) => { const s = clean(x); return s && (s.includes(t.replaceAll("|", "")) || t.replaceAll("|", "").includes(s)); });
      if (k < 0) return false;
      await spans.nth(k).click();
      return true;
    }
    case "I10":
      for (const it of i.items) {
        const b = box.locator(".c-tb").filter({ hasText: it.label.slice(0, 40) }).first();
        if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
        await page.waitForTimeout(120);
      }
      return true;
    case "I11": {
      // Something other than the example, so the round pays.
      const text = `${i.exampleText ?? ""}\n내 어시스턴트가 돌려준 결과예요. `.padEnd(i.minChars + 40, "정리한 내용이에요. ");
      const area = box.locator("textarea");
      if (await area.isEnabled()) await area.fill(text);
      return true;
    }
    case "terms": {
      for (const b of await box.locator(".c-terms button").all()) await b.click();
      return true;
    }
    case "seam": await box.locator(".c-gap").nth(i.answer).click(); return true;
    case "I1": {
      const find = (text) => {
        for (const c of i.cards) {
          if (squash(c.text) === text) return c.answer;
          for (const s of c.split ?? []) if (squash(s.text) === text) return s.answer;
        }
        return null;
      };
      for (let n = 0; n < i.cards.length * 4; n++) {
        const card = box.locator(".c-card:not(.is-back):not(.is-fin) > div").first();
        if (!(await card.count())) return true;
        const answer = find(squash(await card.innerText()));
        if (!answer) { await page.waitForTimeout(250); continue; }
        await box.locator(".c-bins > *").nth(i.bins.indexOf(answer)).click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(420);
      }
      return true;
    }
    default: return false;
  }
}

async function playMission(page, m) {
  await page.goto(`${BASE}/app/course/m/${encodeURIComponent(m.id)}`, { waitUntil: "networkidle" });
  if (!page.url().includes("/m/")) return problem(m.id, `does not open (${page.url()})`);
  for (let n = 0; n < m.screens.length; n++) {
    const s = m.screens[n];
    await page.waitForTimeout(350);
    const before = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, vw: innerWidth }));
    if (before.w > before.vw + 1) problem(m.id, `${s.id} is wider than the phone (${before.w} > ${before.vw})`);
    if (out) await page.screenshot({ path: join(out, `${m.id}-${String(n + 1).padStart(2, "0")}a.png`), fullPage: true });
    // Twice: a choice can bring in a step that was hidden.
    const seen = new Set();
    for (let pass = 0; pass < 2; pass++) {
      for (const i of interactions(s.blocks)) {
        const box = page.locator(`[data-iid="${i.id}"]`);
        if (seen.has(i.id) || !(await box.count())) continue;
        seen.add(i.id);
        const ok = await play(page, i, box).catch((e) => { problem(m.id, `${i.id} ${i.type}: ${String(e).split("\n")[0]}`); return true; });
        if (!ok) problem(m.id, `${i.id} ${i.type}: the right answer is not on the screen`);
        await page.waitForTimeout(250);
      }
    }
    if (out && seen.size) await page.screenshot({ path: join(out, `${m.id}-${String(n + 1).padStart(2, "0")}b.png`), fullPage: true });
    // The bar saves an open round first, then moves on.
    let moved = false;
    for (let k = 0; k < 5 && !moved; k++) {
      const bar = page.locator(".c-actionbar button").first();
      // A save takes a moment; a bar that stays off means the step was not finished.
      const t0 = Date.now();
      await page.waitForFunction(() => document.querySelector(".c-actionbar button")?.getAttribute("aria-disabled") !== "true", null, { timeout: 20000 }).catch(() => {});
      if (!(await bar.count())) { moved = true; break; }
      if ((await bar.getAttribute("aria-disabled")) === "true") break;
      if (process.env.TRACE) console.log("  tap", new Date().toISOString().slice(17, 23), s.id, await bar.innerText());
      await bar.click();
      // Moved = the step number changed or the end screen came (a save alone keeps the step).
      moved = await page.waitForFunction((no) => {
        const text = document.querySelector("main")?.textContent ?? "";
        const bar = document.querySelector(".c-actionbar button");
        if (/저장하는 중/.test(bar?.textContent ?? "")) return false;
        const now = Number(/(\d+)단계/.exec(text.replace(/^.*?XP/s, ""))?.[1] ?? 0);
        return now !== no;
      }, n + 1, { timeout: k ? 20000 : 15000 }).then(() => true, () => false);
      if (Date.now() - t0 > 9000) console.log(`SLOW ${m.id} ${s.id}: ${Date.now() - t0} ms to move on`);
    }
    if (!moved) return problem(m.id, `stuck on ${s.id}: ${(await page.locator(".c-actionbar").innerText()).replace(/\s+/g, " ")}`);
  }
  const big = page.locator(".c-big");
  if (!(await big.waitFor({ timeout: 12000 }).then(() => true, () => false))) return problem(m.id, `no reward screen: ${(await page.locator(".c-actionbar, main").first().innerText()).replace(/\s+/g, " ").slice(0, 160)}`);
  await page.waitForTimeout(1300);
  if (out) await page.screenshot({ path: join(out, `${m.id}-99.png`), fullPage: true });
  const [, max, got] = /에서 (\d+) XP 가운데 (\d+)/.exec(await big.getAttribute("aria-label")) ?? [];
  if (await page.getByText("이 활동은 아직 준비 중이에요").count()) problem(m.id, "shows an unknown step");
  if (max !== got) problem(m.id, `all right answers pay ${got} of ${max} XP`);
  played++;
}

if (out) mkdirSync(out, { recursive: true });
const cookie = session("learner").split("\n").filter((l) => !l.startsWith("//")).join("\n");
const email = `phase1a-learner+${tag}@innovlabs.test`;
let userId;
for (let p = 1; p <= 20 && !userId; p++) userId = (await admin.auth.admin.listUsers({ page: p, perPage: 200 })).data.users.find((u) => u.email === email)?.id;
if (process.env.GRANT) {
  // On a site that reads the table, the paid levels need a grant; it is removed at the end.
  const { error } = await admin.from("course_entitlement").insert({ user_id: userId, courses: ["*"], source: "grant", note: "play check", granted_by: "scripts/checks/course-play.mjs" });
  if (error) throw new Error(error.message);
}
const ctx = await chromium.launchPersistentContext(join(homedir(), ".cache/claude-chrome/course-play", tag.replace(/.*-/, "")), { channel: "chrome", headless: true, viewport: { width: 375, height: 812 }, locale: "ko-KR", reducedMotion: "reduce" });
try {
  await ctx.clearCookies();
  const page = ctx.pages()[0];
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(60000);
  let current = "";
  page.on("pageerror", (e) => problem(current, `browser error: ${e.message.slice(0, 160)}`));
  if (process.env.TRACE) page.on("requestfinished", (r) => { if (r.url().includes("/api/course/")) console.log("  net", new Date().toISOString().slice(17, 23), new URL(r.url()).pathname, Math.round(r.timing().responseEnd), (r.postData() ?? "").slice(0, 90)); });
  page.on("response", (r) => { if (r.status() >= 400 && r.url().includes("/api/course/")) problem(current, `${r.status()} from ${new URL(r.url()).pathname}`); });
  await page.goto(`${BASE}/login`);
  await page.evaluate((js) => { localStorage.clear(); sessionStorage.clear(); (0, eval)(js); }, cookie);
  for (const entry of list.split(",")) {
    const [course, level] = [entry.split(":")[0], Number(entry.split(":")[1])];
    // Open the gate: the level before counts as done for this throwaway account.
    const beforeCourse = level <= 4 ? "spine0" : level === 11 ? "DOC" : course;
    const boss = level > 1 ? missionsOf(beforeCourse, level - 1).find((m) => m.boss)?.id : null;
    if (boss) await admin.from("course_progress").upsert({ user_id: userId, mission_id: boss, screen: 1, done_at: new Date().toISOString() });
    const missions = missionsOf(course, level);
    if (!missions.length) problem(entry, "no files");
    for (const m of missions) {
      if (process.env.ONLY && !process.env.ONLY.split(",").includes(m.id)) {
        await admin.from("course_progress").upsert({ user_id: userId, mission_id: m.id, screen: 1, done_at: new Date().toISOString() });
        continue;
      }
      current = m.id;
      const n = problems;
      await playMission(page, m).catch((e) => problem(m.id, String(e).split("\n").filter((l) => !/retrying|waiting \d|done scrolling|scrolling into/.test(l)).slice(0, 9).join(" | ")));
      console.log(`${problems === n ? "ok     " : "       "} ${m.id} ${m.title}`);
      // A mission that got stuck must not hide the ones after it.
      await admin.from("course_progress").upsert({ user_id: userId, mission_id: m.id, screen: m.screens.length, done_at: new Date().toISOString() });
    }
  }
} finally {
  await ctx.close();
  if (process.env.GRANT) await admin.from("course_entitlement").delete().eq("user_id", userId).eq("note", "play check");
  session("cleanup");
}
console.log(`${played} missions played to the end, ${problems} problem(s)`);
process.exit(problems ? 1 : 0);
