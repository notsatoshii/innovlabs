// Server reads for the twelve levels (pure rules in ./levels.ts): the
// learner's track course, whether a level is done, and the overview the level
// strip and the end card read. Reads go through the caller's own client;
// titles of a level the learner may not read come from course_level_preview
// (0014, titles only).

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSession } from "@/lib/auth/session";
import { getMyConfirmedTrack } from "@/lib/courses/queries";
import { TRACK_CODE_BY_ID, type TrackCode } from "@/lib/resources/types";
import { supabaseServer } from "@/lib/supabase/server";
import { getLevelPreview, hasCourseAccess, type LevelPreview } from "./access";
import { getLevelMissions, onPath, skipTestOf } from "./content";
import {
  LEVELS,
  bossOf,
  courseForLevel,
  isCanonical,
  levelDoneAt,
  levelStatuses,
  previousLevel,
  type CourseCode,
  type LevelStatus,
} from "./levels";

/** The signed-in learner's track course: staff-confirmed first, else the survey's. Null without one. */
export const learnerTrackCode = cache(async (): Promise<TrackCode | null> => {
  const session = await getSession();
  if (!session?.profile) return null;
  const confirmed = await getMyConfirmedTrack();
  if (confirmed?.track) return confirmed.track;
  const id = session.profile.track;
  return id ? (TRACK_CODE_BY_ID[id] ?? null) : null;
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

/** When the learner finished a level (boss done or skip test passed), or null. */
export async function levelDoneFor(db: SupabaseClient, userId: string, course: string, level: number): Promise<string | null> {
  const keys = await levelKeys(course, level);
  if (!keys.boss) return null;
  const rows = await readDoneRows(db, userId, [keys.boss, ...(keys.skip ? [keys.skip] : [])]);
  return levelDoneAt(rows.get(keys.boss), keys.skip ? rows.get(keys.skip) : null);
}

/**
 * The cross-level gate for a mission's level: null when none applies (Level 1,
 * or a level off the learner's map such as the check fixtures), else when the
 * previous level was done ({ doneAt: null } while it is not).
 */
export async function levelGateFor(
  db: SupabaseClient,
  userId: string,
  course: string,
  level: number,
): Promise<{ doneAt: string | null } | null> {
  if (level <= 1) return null;
  const track = await learnerTrackCode();
  if (!isCanonical(course, level, track)) return null;
  const prev = previousLevel(course, level, track);
  if (!prev) return { doneAt: null };
  return { doneAt: await levelDoneFor(db, userId, prev.course, prev.level) };
}

export interface LevelInfo {
  level: number;
  /** The course the level belongs to for this learner; null for Levels 4–10 without a track. */
  course: CourseCode | null;
  status: LevelStatus;
  /** The level's title when its content names one ("" otherwise). */
  title: string;
  /** Titles and minutes, readable without access; null without content. */
  preview: LevelPreview | null;
}

/** All twelve levels for the signed-in learner, in order. */
export const getLevelOverview = cache(async (userId: string): Promise<LevelInfo[]> => {
  const db = await supabaseServer();
  const track = await learnerTrackCode();
  const base = await Promise.all(
    LEVELS.map(async (level) => {
      const course = courseForLevel(level, track);
      const preview = course ? await getLevelPreview(course, level) : null;
      const access = course && preview ? await hasCourseAccess(course, level) : false;
      const keys = course && preview ? await levelKeys(course, level) : { boss: null, skip: null };
      return { level, course, preview, access, keys };
    }),
  );
  const ids = base.flatMap((b) => [b.keys.boss, b.keys.skip].filter((x): x is string => !!x));
  const rows = await readDoneRows(db, userId, [...new Set(ids)]);
  const statuses = levelStatuses(
    base.map((b) => ({
      level: b.level,
      hasContent: b.preview !== null,
      access: b.access,
      done: !!b.keys.boss && !!levelDoneAt(rows.get(b.keys.boss), b.keys.skip ? rows.get(b.keys.skip) : null),
    })),
  );
  return base.map((b, k) => ({
    level: b.level,
    course: b.course,
    status: statuses[k],
    title: b.preview?.title ?? "",
    preview: b.preview,
  }));
});
