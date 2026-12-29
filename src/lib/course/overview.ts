// Server reads for the twelve levels (pure rules in ./levels.ts): the
// learner's track course, whether a level is done, the cross-level gate, and
// the overview the level strip and the end card read. Reads go through the
// caller's own client, so RLS decides access: a level whose rows come back is
// readable (has_course_access, 0014) and has content. Titles of a level the
// learner may not read come from course_level_preview (titles only).

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSession } from "@/lib/auth/session";
import { getMyConfirmedTrack } from "@/lib/courses/queries";
import { TRACK_CODE_BY_ID, type TrackCode } from "@/lib/resources/types";
import { pathTrack } from "./levels";
import { supabaseServer } from "@/lib/supabase/server";
import { getLevelPreview, type LevelPreview } from "./access";
import { getLevelMissions, onPath, skipTestOf } from "./content";
import {
  LEVELS,
  TRACK_CODES,
  bossOf,
  courseForLevel,
  gateRule,
  levelDoneAt,
  levelStatuses,
  type CourseCode,
  type GateRule,
  type LevelStatus,
} from "./levels";

/** The signed-in learner's track course: staff-confirmed first, else the survey's. Null without one. */
export const learnerTrackCode = cache(async (): Promise<TrackCode | null> => {
  const session = await getSession();
  if (!session?.profile) return null;
  const confirmed = await getMyConfirmedTrack();
  if (confirmed?.track) return confirmed.track;
  const id = session.profile.track;
  return (id && TRACK_CODE_BY_ID[id]) || pathTrack(session.profile.path);
});

/** The ids that decide whether a level is done: its boss and its skip test (either may be missing). */
const levelKeys = cache(async (course: string, level: number): Promise<{ boss: string | null; skip: string | null }> => {
  const all = await getLevelMissions(course, level);
  const path = onPath(all);
  if (path.length > 0) return { boss: bossOf(path)?.id ?? null, skip: skipTestOf(all)?.id ?? null };
  // Not readable (not bought) or no content: the preview still names the boss.
  const preview = await getLevelPreview(course, level);
  return { boss: preview ? (bossOf(preview.missions)?.id ?? null) : null, skip: null };
});

type DoneRow = { mission_id: string; done_at: string | null; result: string | null };

async function readDoneRows(db: SupabaseClient, userId: string, ids: string[]): Promise<Map<string, DoneRow>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await db
    .from("course_progress")
    .select("mission_id, done_at, result")
    .eq("user_id", userId)
    .in("mission_id", ids);
  if (error) throw new Error(`course_progress read failed: ${error.message}`);
  return new Map(((data ?? []) as DoneRow[]).map((r) => [r.mission_id, r]));
}

/** When the learner finished any of these levels (boss done or skip test passed): the earliest, or null. */
async function levelsDoneAt(db: SupabaseClient, userId: string, levels: { course: string; level: number }[]): Promise<string | null> {
  const keys = await Promise.all(levels.map((l) => levelKeys(l.course, l.level)));
  const ids = keys.flatMap((k) => [k.boss, k.skip].filter((x): x is string => !!x));
  if (ids.length === 0) return null;
  const rows = await readDoneRows(db, userId, ids);
  const at = keys
    .map((k) => (k.boss ? levelDoneAt(rows.get(k.boss), k.skip ? rows.get(k.skip) : null) : null))
    .filter((x): x is string => !!x)
    .sort();
  return at[0] ?? null;
}

/** When the learner finished a level (boss done or skip test passed), or null. */
export async function levelDoneFor(db: SupabaseClient, userId: string, course: string, level: number): Promise<string | null> {
  return levelsDoneAt(db, userId, [{ course, level }]);
}

/** When the learner met a gate rule (levels.ts gateRule), or null while not. */
export async function ruleDoneAt(db: SupabaseClient, userId: string, rule: Exclude<GateRule, { kind: "none" }>): Promise<string | null> {
  if (rule.kind === "level") return levelDoneFor(db, userId, rule.course, rule.level);
  return levelsDoneAt(
    db,
    userId,
    TRACK_CODES.map((course) => ({ course, level: rule.level })),
  );
}

/**
 * The cross-level gate for a course level: null when none applies (Level 1,
 * the check-fixture zone), else when the level it waits for was done
 * ({ doneAt: null } while it is not).
 */
export async function levelGateFor(
  db: SupabaseClient,
  userId: string,
  course: string,
  level: number,
): Promise<{ doneAt: string | null } | null> {
  const rule = gateRule(course, level);
  if (rule.kind === "none") return null;
  return { doneAt: await ruleDoneAt(db, userId, rule) };
}

interface MetaRow {
  mission_id: string;
  course: string;
  level: number;
  ord: number;
  boss: boolean | null;
  kind: string | null;
  title: string | null;
  minutes: number | null;
  level_title: string | null;
  level_goal: string | null;
}

const previewDir = process.env.NODE_ENV !== "production" ? process.env.COURSE_CONTENT_PREVIEW_DIR : undefined;

/** The rows of these courses the learner may read (RLS), titles only, in one query. A read error throws. */
const readableMeta = cache(async (coursesKey: string): Promise<MetaRow[]> => {
  const courses = coursesKey.split(",").filter(Boolean);
  if (courses.length === 0) return [];
  if (previewDir) {
    // Development preview (content.ts): the files stand in for the table.
    const all = await Promise.all(courses.flatMap((c) => LEVELS.map((l) => getLevelMissions(c, l))));
    return all.flat().map((m) => ({
      mission_id: m.id,
      course: m.course,
      level: m.level,
      ord: m.ord,
      boss: m.boss ?? null,
      kind: m.kind ?? null,
      title: m.title,
      minutes: m.minutes,
      level_title: m.levelTitle ?? null,
      level_goal: m.levelGoal ?? null,
    }));
  }
  const db = await supabaseServer();
  const { data, error } = await db
    .from("course_content")
    .select(
      "mission_id, course, level, ord, boss:data->boss, kind:data->>kind, title:data->>title, minutes:data->minutes, level_title:data->>levelTitle, level_goal:data->>levelGoal",
    )
    .in("course", courses)
    .order("ord", { ascending: true });
  if (error) throw new Error(`course_content read failed: ${error.message}`);
  return (data ?? []) as MetaRow[];
});

export interface LevelInfo {
  level: number;
  /** The course the level belongs to for this learner; null for Levels 4–10 without a track. */
  course: CourseCode | null;
  status: LevelStatus;
  /** The learner may read the level's missions (their rows came back). */
  access: boolean;
  /** The level's title when its content names one ("" otherwise). */
  title: string;
  /** Titles and minutes; null without content. */
  preview: LevelPreview | null;
}

/**
 * All twelve levels for the signed-in learner, in order. One content read
 * for the readable levels, the preview RPC (in parallel) for the others,
 * one progress read. A failed preview counts as no content; a failed
 * content read throws (the page then still shows Level 1).
 */
export const getLevelOverview = cache(async (userId: string): Promise<LevelInfo[]> => {
  const db = await supabaseServer();
  const track = await learnerTrackCode();
  const courses = LEVELS.map((level) => courseForLevel(level, track));
  const coursesKey = [...new Set(courses.filter((c): c is CourseCode => !!c))].sort().join(",");
  const [meta, previews] = await Promise.all([
    readableMeta(coursesKey),
    Promise.all(LEVELS.map((level, k) => (courses[k] ? getLevelPreview(courses[k], level) : Promise.resolve(null)))),
  ]);

  const base = LEVELS.map((level, k) => {
    const course = courses[k];
    const rows = course ? meta.filter((r) => r.course === course && r.level === level) : [];
    const path = rows.filter((r) => r.kind !== "skip_test");
    const access = path.length > 0;
    const preview: LevelPreview | null = access
      ? {
          course: course as string,
          level,
          title: path.find((r) => r.level_title)?.level_title ?? "",
          goal: path.find((r) => r.level_goal)?.level_goal ?? "",
          missions: path.map((r) => ({
            id: r.mission_id,
            title: r.title ?? "",
            minutes: typeof r.minutes === "number" ? r.minutes : null,
            boss: r.boss === true,
          })),
        }
      : previews[k];
    const boss = preview ? (bossOf(preview.missions)?.id ?? null) : null;
    const skip = access ? (rows.find((r) => r.kind === "skip_test")?.mission_id ?? null) : null;
    return { level, course, access, preview, boss, skip };
  });

  const ids = base.flatMap((b) => [b.boss, b.skip].filter((x): x is string => !!x));
  const rows = await readDoneRows(db, userId, [...new Set(ids)]);
  const done = base.map((b) => !!b.boss && !!levelDoneAt(rows.get(b.boss), b.skip ? rows.get(b.skip) : null));

  // spine2 L11 follows Level 10 of any track: what was finished before a
  // track change still counts (read only when the map's own Level 10 is not done).
  let prevDone11: boolean | undefined;
  if (base[10].preview && !done[9]) {
    prevDone11 = !!(await ruleDoneAt(db, userId, { kind: "anyTrack", level: 10 }));
  }

  const statuses = levelStatuses(
    base.map((b, k) => ({
      level: b.level,
      hasContent: b.preview !== null,
      access: b.access,
      done: done[k],
      ...(b.level === 11 && prevDone11 !== undefined ? { prevDone: prevDone11 } : {}),
    })),
  );
  return base.map((b, k) => ({
    level: b.level,
    course: b.course,
    status: statuses[k],
    access: b.access,
    title: b.preview?.title ?? "",
    preview: b.preview,
  }));
});
