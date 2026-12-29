// /app/course: the online course's level map (phase-online O1). Server
// component. The /app layout guards sign-in and the survey gate; any learner
// with a profile sees World 0 Level 1 (O1-D1).
//
// Multi-level: `?level=N` (1–12) picks the level; without it (or with a bad
// value) the map opens on the furthest open level (levels.ts defaultLevel).
// A level that plays shows its mission path as before; a paid, locked or
// 준비 중 level shows its card (LevelGate). The level strip moves between them.

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { getMyConfirmedTrack } from "@/lib/courses/queries";
import { defaultLevel, isPlayable, parseLevelParam, pathTrack } from "@/lib/course/levels";
import { getLevelOverview, type LevelInfo } from "@/lib/course/overview";
import { trackNameOf } from "@/lib/course/slots";
import { getLevelState } from "@/lib/course/state";
import type { LevelState } from "@/lib/course/types";
import { LevelMap } from "@/components/course/LevelMap";
import { LevelGate, LevelStrip, eulReul } from "@/components/course/LevelStrip";
import type { LevelEnd } from "@/components/course/RewardScreen";
import { loadInterest, loadOwnWork } from "./load";

export const metadata: Metadata = { title: "온라인 과정" };

const NOTES: Record<string, string> = {
  locked: "그 미션은 아직 잠겨 있어요. 앞 미션을 먼저 끝내 주세요.",
  paid: "그 미션은 수강 신청을 하신 뒤에 열려요.",
  // The mission page's redirect when the level gate (not a mission) holds it.
  level_locked: "그 레벨은 아직 잠겨 있어요. 앞 레벨을 먼저 끝내 주세요.",
  missing: "그 미션을 찾지 못했어요. 레벨 지도에서 다시 골라 주세요.",
  skip: "건너뛰기 시험은 지금 볼 수 없어요. 미션을 시작했거나 이미 본 경우예요.",
};
/** NOTES.paid, said of a whole level (the paid level card). */
const PAID_LEVEL = "이 레벨은 수강 신청을 하신 뒤에 열려요.";

/** The line over a level's title: World 0 for spine0, the track for 4–10, World 2 for spine2. */
function kickerOf(info: LevelInfo, trackName: string | null): string {
  if (info.level <= 3) return "월드 0 · 기초";
  if (info.level >= 11) return "월드 2";
  return trackName ?? "내 트랙";
}

export default async function CoursePage({
  searchParams,
}: {
  searchParams: Promise<{ note?: string | string[]; level?: string | string[] }>;
}) {
  const session = await getSession();
  // The /app layout already guarantees a profile; this keeps the types honest.
  if (!session?.profile) redirect("/start");

  const { note, level: levelParam } = await searchParams;
  const noteText = typeof note === "string" ? (NOTES[note] ?? null) : null;

  let overview: LevelInfo[] | null = null;
  try {
    overview = await getLevelOverview(session.user.id);
  } catch (e) {
    console.error("course level overview failed:", (e as Error).message);
  }
  const statuses = overview?.map((l) => l.status) ?? [];
  const current = parseLevelParam(levelParam) ?? (overview ? defaultLevel(statuses) : 1);
  const info = overview?.[current - 1] ?? null;

  const confirmed = await getMyConfirmedTrack();
  const trackName = trackNameOf(session.profile.track, confirmed?.track ?? pathTrack(session.profile.path));
  const strip = overview ? (
    <LevelStrip levels={overview.map((l) => ({ level: l.level, title: l.title, status: l.status }))} current={current} />
  ) : null;
  const kicker = info ? kickerOf(info, trackName) : "월드 0 · 기초";

  // A level that does not play: its card. A done level the learner can no
  // longer read (access revoked) shows the paid card too.
  const gateStatus = info ? (!isPlayable(info.status) ? info.status : !info.access ? "paid" : null) : null;
  if (info && gateStatus && gateStatus !== "open" && gateStatus !== "done") {
    const prev = overview?.[current - 2] ?? null;
    // The waitlist tap works once the level before is done (the interest route's rule).
    const waitlist =
      gateStatus === "soon" && info.course && (current === 1 || prev?.status === "done")
        ? { course: info.course, joined: await loadInterest(session.user.id, info.course, current) }
        : null;
    return (
      <LevelGate
        level={current}
        status={gateStatus}
        kicker={kicker}
        preview={info.preview}
        strip={strip}
        // The card already says it; the redirect's note would repeat it.
        note={(note === "paid" && gateStatus === "paid") || (note === "level_locked" && gateStatus === "locked") ? null : noteText}
        paidNote={PAID_LEVEL}
        noTrack={info.course === null}
        prevStatus={prev?.status ?? null}
        waitlist={waitlist}
      />
    );
  }

  // Level 1 reads as before even when the overview failed.
  const course = info?.course ?? (current === 1 ? "spine0" : null);
  let state: LevelState | null = null;
  if (course) {
    try {
      state = await getLevelState(session.user.id, course, current);
    } catch (e) {
      console.error("course level state failed:", (e as Error).message);
    }
  }

  if (!state) {
    return (
      <main className="flex w-full flex-col gap-4">
        <section className="nb-card px-5 py-5">
          <p className="mb-1 text-xs font-extrabold text-[var(--nb-pink-deep)]">온라인 과정</p>
          <h1 className="mb-2 text-2xl leading-snug">
            레벨 {current}
            {eulReul(current)} 준비하고 있어요
          </h1>
          <p className="text-[15px] leading-relaxed text-gray-700">
            미션을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.
          </p>
        </section>
        <Link href="/app/courses" className="nb-btn nb-btn-white block px-4 py-3 text-center text-[15px]">
          코스로 돌아가기
        </Link>
      </main>
    );
  }

  // Once the level is done (the one rule: boss done or skip test passed):
  // the track and what comes next (audience review #1).
  const levelDone = info
    ? info.status === "done"
    : state.missions.some((m) => m.boss && m.status === "done") || state.skipTest.result === "passed";
  let levelEnd: LevelEnd | null = null;
  if (course && levelDone) {
    const next = overview?.[current] ?? null;
    const [own, interested] = await Promise.all([
      loadOwnWork(session.profile),
      next?.course ? loadInterest(session.user.id, next.course, next.level) : Promise.resolve(false),
    ]);
    levelEnd = {
      course,
      level: state.level,
      trackName,
      trackFrom: confirmed?.track ? "staff" : trackName ? "survey" : null,
      candidate1: own.drillTask,
      card: own.drill.card ?? null,
      interested,
      next: next ? { level: next.level, course: next.course, status: next.status, title: next.title } : null,
    };
  }

  return <LevelMap state={state} note={noteText} levelEnd={levelEnd} strip={strip} kicker={kicker} />;
}
