// The course's twelve levels (phase-online, engine item "multi-level
// plumbing"). Pure: no I/O, so the self-test (scripts/course/levels-selftest.ts)
// and the client can import it.
//
// Levels 1–3 are course spine0, 4–10 the learner's track course (a track
// code), 11–12 spine2. A level's state for one learner on the map:
//   done   — its boss is done, or its skip test was passed (the one rule)
//   soon   — no content yet (or levels 4–10 for a learner without a track)
//   paid   — content exists but the learner may not read it (wins over
//            locked: finishing the previous level would not open it)
//   locked — the previous level is not done
//   open   — otherwise. Level 1 is always open (when it has content and access).
//
// The cross-level gate (gateRule) follows each course's own chain, whatever
// the learner's map shows: spine0 L2–3 wait for spine0's previous level; a
// track's L4 waits for spine0 L3 and its L5–10 for that track's previous
// level; spine2 L11 waits for Level 10 of any track (so a learner whose
// confirmed track changed keeps what they finished), spine2 L12 for spine2
// L11. Only the check-fixture zone is exempt: spine0 above Level 3 and
// spine2 below Level 11 (scripts/checks/course-o1.mjs).

import type { TrackCode } from "@/lib/resources/types";
import type { MissionContent } from "./types";

export type CourseCode = MissionContent["course"];
export type LevelStatus = "done" | "open" | "locked" | "paid" | "soon";

export const LEVEL_COUNT = 12;
export const LEVELS: readonly number[] = Array.from({ length: LEVEL_COUNT }, (_, k) => k + 1);

export const TRACK_CODES: readonly TrackCode[] = ["DOC", "RES", "DAT", "SAL", "CON", "MGT", "SMB"];

export function isTrackCode(value: unknown): value is TrackCode {
  return typeof value === "string" && (TRACK_CODES as readonly string[]).includes(value);
}

export function isLevel(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= LEVEL_COUNT;
}

/** A `level` search param: "1" to "12" exactly, else null (arrays, "01", "3.0", "abc"). */
export function parseLevelParam(raw: unknown): number | null {
  if (typeof raw !== "string" || !/^[1-9][0-9]?$/.test(raw)) return null;
  const n = Number(raw);
  return isLevel(n) ? n : null;
}

/** The course a level belongs to for this learner; null for Levels 4–10 without a track, or a level out of range. */
export function courseForLevel(level: number, track: TrackCode | null): CourseCode | null {
  if (!isLevel(level)) return null;
  if (level <= 3) return "spine0";
  if (level >= 11) return "spine2";
  return track;
}

/** What the first mission (and the skip test) of a course level waits for. */
export type GateRule =
  | { kind: "none" } // Level 1, or the check-fixture zone
  | { kind: "level"; course: string; level: number } // that level done
  | { kind: "anyTrack"; level: number }; // that level of any track course done

export function gateRule(course: string, level: number): GateRule {
  if (!isLevel(level) || level <= 1) return { kind: "none" };
  if (course === "spine0") return level <= 3 ? { kind: "level", course, level: level - 1 } : { kind: "none" };
  if (course === "spine2") {
    if (level === 11) return { kind: "anyTrack", level: 10 };
    return level === 12 ? { kind: "level", course, level: 11 } : { kind: "none" };
  }
  if (level === 4) return { kind: "level", course: "spine0", level: 3 };
  return { kind: "level", course, level: level - 1 };
}

/**
 * The level before (course, level) for the interest tap: the gate's rule,
 * or in the fixture zone the same course one level down. Null for Level 1.
 */
export function previousLevel(course: string, level: number): Exclude<GateRule, { kind: "none" }> | null {
  if (!isLevel(level) || level <= 1) return null;
  const rule = gateRule(course, level);
  return rule.kind === "none" ? { kind: "level", course, level: level - 1 } : rule;
}

/** The boss of a level: the mission marked boss, else the last by order. Null for no missions. */
export function bossOf<T extends { id: string; boss?: boolean }>(missions: readonly T[]): T | null {
  return missions.find((m) => m.boss === true) ?? missions[missions.length - 1] ?? null;
}

/** What decides one level's state. */
export interface LevelFacts {
  level: number;
  hasContent: boolean;
  access: boolean;
  /** Boss done or skip test passed. */
  done: boolean;
  /** Overrides "the level before is done" (spine2 L11: any track's Level 10). */
  prevDone?: boolean;
}

/** Each level's state, in level order. `facts` holds one entry per level 1..12 (missing levels count as soon). */
export function levelStatuses(facts: readonly LevelFacts[]): LevelStatus[] {
  const by = new Map(facts.map((f) => [f.level, f]));
  return LEVELS.map((level) => {
    const f = by.get(level);
    if (!f) return "soon";
    if (f.done) return "done";
    if (!f.hasContent) return "soon";
    if (!f.access) return "paid";
    const prevDone = f.prevDone ?? (level === 1 || !!by.get(level - 1)?.done);
    return prevDone ? "open" : "locked";
  });
}

/** The level the map opens on: the furthest open level, else the furthest done one, else 1. */
export function defaultLevel(statuses: readonly LevelStatus[]): number {
  const last = (s: LevelStatus) => statuses.lastIndexOf(s);
  const open = last("open");
  if (open >= 0) return open + 1;
  const done = last("done");
  return done >= 0 ? done + 1 : 1;
}

/**
 * When a level counts as done: its boss has done_at, or its skip test was
 * passed. Returns when (the boss first), else null.
 */
export function levelDoneAt(
  boss: { done_at: string | null } | null | undefined,
  skip: { done_at: string | null; result: string | null } | null | undefined,
): string | null {
  if (boss?.done_at) return boss.done_at;
  if (skip?.result === "passed") return skip.done_at ?? null;
  return null;
}

/**
 * A path mission's status. `first`: no mission of its level comes before it.
 * `levelGate`: for the first mission of a gated level, whether the level it
 * waits for is done (null when no gate applies). The gate holds even when
 * the mission names its own requires.
 */
export function missionStatus(input: {
  done: boolean;
  requiresDone: boolean;
  first: boolean;
  levelGate: boolean | null;
}): "done" | "open" | "locked" {
  if (input.done) return "done";
  if (!input.requiresDone) return "locked";
  if (input.first && input.levelGate === false) return "locked";
  return "open";
}

/** The level map at a level (a bare /app/course opens the furthest open level instead). */
export function mapHref(level: number): string {
  return `/app/course?level=${level}`;
}

/** A level's map is playable (the mission path) in these states. */
export function isPlayable(status: LevelStatus): boolean {
  return status === "open" || status === "done";
}

/** The number a learner sees: "M4.1DOC" → "4.1" (track missions carry their track's code). */
export const missionNo = (id: string): string => id.replace(/^M/, "").replace(/[A-Z]+$/, "");

/** The track of a member whose survey gives none: an academy owner runs a small business. */
export const pathTrack = (path: string): TrackCode | null => (path === "hagwon" ? "SMB" : null);
