// The course's twelve levels (phase-online, engine item "multi-level
// plumbing"). Pure: no I/O, so the self-test (scripts/course/levels-selftest.ts)
// and the client can import it.
//
// Levels 1–3 are course spine0, 4–10 the learner's track course (a track
// code), 11–12 spine2. A level's state for one learner:
//   done   — its boss is done, or its skip test was passed
//   soon   — no content yet (or levels 4–10 for a learner without a track)
//   paid   — content exists but has_course_access is false (wins over locked:
//            finishing the previous level would not open it)
//   locked — the previous level is not done
//   open   — otherwise. Level 1 is always open (when it has content and access).
//
// A level's "canonical" course is the one the map shows for it. Fixture
// missions (scripts/checks/course-o1.mjs) sit on spine0 Levels 11 and 12,
// off the map; the cross-level gate applies to canonical levels only, so
// those fixtures keep playing on their own.

import type { TrackCode } from "@/lib/resources/types";
import type { MissionContent } from "./types";

export type CourseCode = MissionContent["course"];
export type LevelStatus = "done" | "open" | "locked" | "paid" | "soon";

export const LEVEL_COUNT = 12;
export const LEVELS: readonly number[] = Array.from({ length: LEVEL_COUNT }, (_, k) => k + 1);

const TRACK_CODES: readonly TrackCode[] = ["DOC", "RES", "DAT", "SAL", "CON", "MGT", "SMB"];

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

/** Whether (course, level) is where the map puts that level for this learner. */
export function isCanonical(course: string, level: number, track: TrackCode | null): boolean {
  return courseForLevel(level, track) === course;
}

/**
 * The level before (course, level): the canonical previous level for a
 * canonical one (Level 4 follows spine0 Level 3; Level 11 follows the track's
 * Level 10), the same course one level down otherwise. Null for Level 1, or
 * Level 11 without a track.
 */
export function previousLevel(
  course: string,
  level: number,
  track: TrackCode | null,
): { course: string; level: number } | null {
  if (!isLevel(level) || level <= 1) return null;
  if (!isCanonical(course, level, track)) return { course, level: level - 1 };
  const before = courseForLevel(level - 1, track);
  return before ? { course: before, level: level - 1 } : null;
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
    if (level > 1 && !by.get(level - 1)?.done) return "locked";
    return "open";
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
 * `levelGate`: for the first mission of a canonical level above 1, whether
 * the previous level is done (null when no gate applies). The gate holds even
 * when the mission names its own requires.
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

/** A level's map is playable (the mission path) in these states. */
export function isPlayable(status: LevelStatus): boolean {
  return status === "open" || status === "done";
}
