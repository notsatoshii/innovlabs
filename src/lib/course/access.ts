// Paid access to the online course (migration 0014). Server only.
//
// The database decides: course_content's select policy calls
// has_course_access(course, level), so a mission a learner has not bought
// simply does not come back from getMission(). These helpers let a page or a
// route tell "not bought" from "does not exist", and list what a locked level
// holds without its text.

import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";

export interface MissionGate {
  course: string;
  level: number;
  /** False when the level is neither free nor covered by an entitlement. */
  allowed: boolean;
}

/** Where a mission sits and whether the caller may open it; null when it does not exist (or the read failed). */
export const getMissionGate = cache(async (missionId: string): Promise<MissionGate | null> => {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("course_mission_gate", { p_mission_id: missionId });
  if (error) {
    console.error("course_mission_gate failed:", error.message);
    return null;
  }
  const row = (Array.isArray(data) ? data[0] : data) as { course?: unknown; level?: unknown; allowed?: unknown } | null;
  if (!row || typeof row.course !== "string" || typeof row.level !== "number") return null;
  return { course: row.course, level: row.level, allowed: row.allowed === true };
});

/** Whether the caller may read this course level. A failed read counts as no access. */
export const hasCourseAccess = cache(async (course: string, level: number): Promise<boolean> => {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("has_course_access", { p_course: course, p_level: level });
  if (error) {
    console.error("has_course_access failed:", error.message);
    return false;
  }
  return data === true;
});

export interface LevelPreview {
  course: string;
  level: number;
  title: string;
  goal: string;
  missions: { id: string; title: string; minutes: number | null; boss: boolean }[];
}

/** Titles and minutes of a level, readable without access to it; null when the level has no content. */
export const getLevelPreview = cache(async (course: string, level: number): Promise<LevelPreview | null> => {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("course_level_preview", { p_course: course, p_level: level });
  if (error) {
    console.error("course_level_preview failed:", error.message);
    return null;
  }
  const rows = (data ?? []) as {
    mission_id: string;
    title: string | null;
    minutes: number | null;
    boss: boolean | null;
    level_title: string | null;
    level_goal: string | null;
  }[];
  if (rows.length === 0) return null;
  return {
    course,
    level,
    title: rows.find((r) => r.level_title)?.level_title ?? "",
    goal: rows.find((r) => r.level_goal)?.level_goal ?? "",
    missions: rows.map((r) => ({
      id: r.mission_id,
      title: r.title ?? "",
      minutes: typeof r.minutes === "number" ? r.minutes : null,
      boss: r.boss === true,
    })),
  };
});
