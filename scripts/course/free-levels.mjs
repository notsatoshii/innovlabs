// Which course levels any signed-in member may open (public.course_free_level).
//   node scripts/course/free-levels.mjs list
//   node scripts/course/free-levels.mjs open-all    every level that has missions (Eric, 2026-12-30: free for now)
//   node scripts/course/free-levels.mjs level-1     back to Level 1 only
// Takes effect at once, no deploy. Grants (grant-access.ts) are not touched.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2]]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const mode = process.argv[2] ?? "list";
if (!["list", "open-all", "level-1"].includes(mode)) throw new Error("list, open-all or level-1");
if (mode === "open-all") {
  const rows = ok(await db.from("course_content").select("course, level"));
  const pairs = [...new Set(rows.map((r) => `${r.course}:${r.level}`))].map((k) => ({ course: k.split(":")[0], level: Number(k.split(":")[1]) }));
  ok(await db.from("course_free_level").upsert(pairs));
}
if (mode === "level-1") ok(await db.from("course_free_level").delete().or("course.neq.spine0,level.gt.1"));
const now = ok(await db.from("course_free_level").select("course, level").order("course").order("level"));
const by = {};
for (const r of now) (by[r.course] ??= []).push(r.level);
console.log(now.length, "free levels:", Object.entries(by).map(([c, l]) => `${c} ${l.join(",")}`).join(" · "));
