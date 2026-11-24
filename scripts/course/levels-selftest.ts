// Self checks for the pure level helpers (src/lib/course/levels.ts): the
// level -> course map, the level param, each level's state, the default
// level, the previous level, the boss, level done and the cross-level gate.
// No database, no network.
//
//   npx tsx scripts/course/levels-selftest.ts

import {
  LEVELS,
  bossOf,
  courseForLevel,
  defaultLevel,
  gateRule,
  isPlayable,
  levelDoneAt,
  levelStatuses,
  mapHref,
  missionStatus,
  parseLevelParam,
  previousLevel,
  type LevelFacts,
} from "../../src/lib/course/levels";
import { validateLevel } from "../../src/lib/course/validate";
import type { MissionContent } from "../../src/lib/course/types";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail?: unknown): void {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  -> " + JSON.stringify(detail)}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// --- Levels and courses ---
check("twelve levels, 1..12", LEVELS.length === 12 && LEVELS[0] === 1 && LEVELS[11] === 12, LEVELS);
{
  const map = LEVELS.map((n) => courseForLevel(n, "DAT"));
  check(
    "levels 1-3 spine0, 4-10 the track, 11-12 spine2",
    eq(map, ["spine0", "spine0", "spine0", "DAT", "DAT", "DAT", "DAT", "DAT", "DAT", "DAT", "spine2", "spine2"]),
    map,
  );
  check("no track: levels 4-10 have no course", courseForLevel(4, null) === null && courseForLevel(10, null) === null && courseForLevel(3, null) === "spine0");
  check("out of range: no course", courseForLevel(0, "DOC") === null && courseForLevel(13, "DOC") === null && courseForLevel(2.5, "DOC") === null);
}

// --- The level param ---
{
  const cases: [unknown, number | null][] = [
    ["1", 1], ["12", 12], ["7", 7], ["0", null], ["13", null], ["99", null], ["01", null], ["3.0", null],
    ["abc", null], ["", null], [" 2", null], ["-1", null], [undefined, null], [["2", "3"], null], [2, null],
  ];
  const bad = cases.filter(([raw, want]) => parseLevelParam(raw) !== want);
  check("level param: only \"1\"..\"12\" exactly", bad.length === 0, bad);
}

// --- The gate's chain (each course's own, whatever the learner's map shows) ---
const lv = (course: string, level: number) => ({ kind: "level", course, level });
check("gate: Level 1 has none", eq(gateRule("spine0", 1), { kind: "none" }) && eq(gateRule("DOC", 1), { kind: "none" }));
check("gate: spine0 L2-3 wait for spine0's previous level", eq(gateRule("spine0", 2), lv("spine0", 1)) && eq(gateRule("spine0", 3), lv("spine0", 2)));
check("gate: L3 -> L4 crosses courses (any track's L4 waits for spine0 L3)", eq(gateRule("DOC", 4), lv("spine0", 3)) && eq(gateRule("SMB", 4), lv("spine0", 3)));
check("gate: a track's L5-10 wait for that track's previous level", eq(gateRule("RES", 5), lv("RES", 4)) && eq(gateRule("RES", 10), lv("RES", 9)));
check("gate: L10 -> L11 crosses courses (spine2 L11 waits for Level 10 of any track)", eq(gateRule("spine2", 11), { kind: "anyTrack", level: 10 }));
check("gate: spine2 L12 waits for spine2 L11", eq(gateRule("spine2", 12), lv("spine2", 11)));
check(
  "gate: only the fixture zone is exempt (spine0 above L3, spine2 below L11)",
  eq(gateRule("spine0", 4), { kind: "none" }) && eq(gateRule("spine0", 12), { kind: "none" }) && eq(gateRule("spine2", 10), { kind: "none" }) && eq(gateRule("spine2", 2), { kind: "none" }),
);
check("gate: a track course off its map levels still has its chain", eq(gateRule("SMB", 2), lv("SMB", 1)) && eq(gateRule("SMB", 12), lv("SMB", 11)));
check("gate: out of range has none", eq(gateRule("DOC", 13), { kind: "none" }) && eq(gateRule("DOC", 0), { kind: "none" }));

// --- Previous level (the interest tap) ---
check("previous of L1: none", previousLevel("spine0", 1) === null);
check("previous of the track's L4: spine0 L3", eq(previousLevel("DOC", 4), lv("spine0", 3)));
check("previous of spine2 L11: any track's L10", eq(previousLevel("spine2", 11), { kind: "anyTrack", level: 10 }));
check("previous in the fixture zone: same course, one down", eq(previousLevel("spine0", 12), lv("spine0", 11)));
check("map link carries the level", mapHref(1) === "/app/course?level=1" && mapHref(12) === "/app/course?level=12");

// --- Level states ---
const facts = (over: Partial<Record<number, Partial<LevelFacts>>>): LevelFacts[] =>
  LEVELS.map((level) => ({ level, hasContent: false, access: false, done: false, ...over[level] }));
{
  // Today: Level 1 free with content, nothing else.
  const s = levelStatuses(facts({ 1: { hasContent: true, access: true } }));
  check("today: L1 open, L2-12 soon", s[0] === "open" && s.slice(1).every((x) => x === "soon"), s);
  check("today: the map opens on L1", defaultLevel(s) === 1);
}
{
  const s = levelStatuses(facts({ 1: { hasContent: true, access: true, done: true } }));
  check("L1 done, L2 no content: L1 done, L2 soon", s[0] === "done" && s[1] === "soon", s);
  check("L1 done, nothing open: the map opens on L1", defaultLevel(s) === 1);
}
{
  const s = levelStatuses(facts({ 1: { hasContent: true, access: true, done: true }, 2: { hasContent: true, access: true } }));
  check("L1 done, L2 has content and access: L2 open, the map opens on L2", s[1] === "open" && defaultLevel(s) === 2, s);
}
{
  const s = levelStatuses(facts({ 1: { hasContent: true, access: true }, 2: { hasContent: true, access: true }, 3: { hasContent: true, access: false } }));
  check("L1 not done: L2 locked", s[1] === "locked", s);
  check("no access: L3 paid (before locked)", s[2] === "paid", s);
  check("the map opens on the furthest open level (L1)", defaultLevel(s) === 1, s);
}
{
  const s = levelStatuses(facts({ 1: { hasContent: true, access: false } }));
  check("L1 content without access: paid", s[0] === "paid", s);
  check("nothing open or done: the map opens on L1", defaultLevel(s) === 1);
}
{
  const s = levelStatuses(facts({ 1: { done: true }, 2: { done: true, hasContent: true, access: false }, 3: { hasContent: true, access: true } }));
  check("done wins over paid; L3 opens after L2 done", s[0] === "done" && s[1] === "done" && s[2] === "open" && defaultLevel(s) === 3, s);
}
{
  // A track change: the map's Level 10 (new track) is not done, but Level 10 of the old track is.
  const base = facts({ 10: { hasContent: true, access: true }, 11: { hasContent: true, access: true } });
  const stuck = levelStatuses(base);
  const kept = levelStatuses(base.map((f) => (f.level === 11 ? { ...f, prevDone: true } : f)));
  check("L11 follows any track's Level 10 (prevDone override), not only the map's", stuck[10] === "locked" && kept[10] === "open", [stuck[10], kept[10]]);
}
check("missing facts count as soon", eq(levelStatuses([]).slice(0, 2), ["soon", "soon"]));
check("playable: open and done only", isPlayable("open") && isPlayable("done") && !isPlayable("locked") && !isPlayable("paid") && !isPlayable("soon"));

// --- Boss and level done ---
check("boss: the one marked boss", bossOf([{ id: "a" }, { id: "b", boss: true }, { id: "c" }])?.id === "b");
check("boss: else the last", bossOf([{ id: "a" }, { id: "c" }])?.id === "c");
check("boss: none for no missions", bossOf([]) === null);
check("done: boss done", levelDoneAt({ done_at: "t1" }, null) === "t1");
check("done: skip passed", levelDoneAt({ done_at: null }, { done_at: "t2", result: "passed" }) === "t2");
check("not done: skip failed, boss open", levelDoneAt({ done_at: null }, { done_at: "t2", result: "failed" }) === null);
check("not done: nothing", levelDoneAt(null, null) === null);

// --- Cross-level gate ---
check("gate: first mission, previous level not done -> locked", missionStatus({ done: false, requiresDone: true, first: true, levelGate: false }) === "locked");
check("gate: first mission, previous level done -> open", missionStatus({ done: false, requiresDone: true, first: true, levelGate: true }) === "open");
check("gate: no gate (L1 or off the map) -> open", missionStatus({ done: false, requiresDone: true, first: true, levelGate: null }) === "open");
check("gate: explicit requires still apply", missionStatus({ done: false, requiresDone: false, first: true, levelGate: true }) === "locked");
check("gate: only the first mission", missionStatus({ done: false, requiresDone: true, first: false, levelGate: false }) === "open");
check("gate: a done mission stays done", missionStatus({ done: true, requiresDone: false, first: true, levelGate: false }) === "done");

// --- Seed validator: an explicit empty requires only on the first mission ---
{
  const m = (id: string, ord: number, requires?: string[]) =>
    ({ id, course: "spine0", level: 2, ord, ...(requires ? { requires } : {}) }) as unknown as MissionContent;
  const bad = validateLevel([m("M2.1", 1), m("M2.2", 2, [])]);
  const ok = validateLevel([m("M2.1", 1, []), m("M2.2", 2)]);
  check("validateLevel: requires [] on a later mission is refused", bad.some((e) => e.includes("empty requires")), bad);
  check("validateLevel: requires [] on the first mission is fine", !ok.some((e) => e.includes("empty requires")), ok);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
