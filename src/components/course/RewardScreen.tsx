"use client";

// The 보상 beat the app renders after a mission's last screen, once the
// server accepted `done`: 모아 cheering, first what the mission saved (with
// [텍스트로 복사] where the mission has an export; L1 review: saved work
// before XP), then the mission's XP counting up over 0.9 s (review P2-6; one
// number, the mission's total out of its maximum, so a reload mid-mission
// never shows "+40" beside "100 / 110": review fix pass 2026-11-22), the
// split by part as chips that pop in one by
// one, level progress with the bar filling, a burst of clay bits, the badges
// this mission awards, the coach line, and the way on. After the boss, the
// level's end card says what comes next (audience review #1). All of it
// holds still under reduced motion and is readable at rest. Timers only (no
// requestAnimationFrame): the hidden review pane does not run animation
// frames.

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import type { MissionContent, XpPart } from "@/lib/course/types";
import { mapHref, type LevelStatus } from "@/lib/course/levels";
import type { DrillDraft, Round2Card, WorkMapDraft } from "@/lib/courses/types";
import type { EditorCategory } from "@/components/lab/work-map/types";
import { resolveSlots, type LiveValues, type SlotValues } from "@/lib/course/fill";
import { drillSheetText, rewardSlots, round2CardText, workMapText } from "@/lib/course/export";
import { Coach } from "./Coach";
import { eul } from "./context";
import { CopyButton } from "./CopyButton";
import { LevelWaitlist } from "./LevelWaitlist";
import { MoaSprite } from "./MoaSprite";

export interface LevelProgress {
  xp: number;
  xpMax: number;
  done: number;
  total: number;
}

/** What the end of a level says (the boss's reward and the level map, once the boss is done). */
export interface LevelEnd {
  course: string;
  level: number;
  /** The learner's track by name; staff-confirmed wins over the survey's. Null without one. */
  trackName: string | null;
  trackFrom: "staff" | "survey" | null;
  /** Candidate #1 by name ("" without a work map). */
  candidate1: string;
  /** The learner's 2라운드 카드 (B1), the Monday action with candidate #1. */
  card: Round2Card | null;
  /** The learner asked to be told when the next level opens (course_interest). */
  interested: boolean;
  /** The next level for this learner (overview.ts); null after Level 12 or when it could not be read. */
  next?: NextLevel | null;
}

export interface NextLevel {
  level: number;
  /** Its course for this learner; null for Levels 4–10 without a track. */
  course: string | null;
  status: LevelStatus;
  title: string;
}

/** What the player holds for the saved lines and the export (MissionContent.saved / export). */
export interface SavedSource {
  workMap: WorkMapDraft;
  drill: DrillDraft;
  /** Pasted assistant outputs (B1), from the learner's own course_local row. */
  rounds: Partial<Record<1 | 2, string>>;
  /** Branch choices made on this mission (the M1.5 gut pick). */
  choices: Readonly<Record<string, string>>;
  categories: EditorCategory[];
  live: LiveValues;
}

/** The id of the mission's pick by feel (an I7 from "p_rows"), if it has one. */
function gutPickId(mission: MissionContent): string | null {
  for (const s of mission.screens) {
    for (const b of s.blocks) if (b.t === "i" && b.i.type === "I7" && b.i.from === "p_rows") return b.i.id;
  }
  return null;
}

/** The mission's saved lines with their slots filled, and its plain-text export. */
function savedOf(mission: MissionContent, src: SavedSource | null): { lines: string[]; text: string | null } {
  if (!src) return { lines: [], text: null };
  const gutId = gutPickId(mission);
  const reward = rewardSlots(src.workMap, src.drill, gutId ? src.choices[gutId] : undefined);
  const values = { ...src.live, ...reward } as unknown as Partial<SlotValues>;
  // A line whose reward slot has no value (no gut pick) is left out.
  const lines = (mission.saved ?? [])
    .filter((line) => !(Object.keys(reward) as (keyof typeof reward)[]).some((k) => reward[k] === "" && line.includes(`{{${k}}}`)))
    .map((line) => resolveSlots(line, values));
  const label = (id: string) => src.categories.find((c) => c.id === id)?.label ?? "";
  let text: string | null = null;
  if (mission.export === "work_map") text = workMapText(src.workMap, label);
  else if (mission.export === "round2_card") text = src.drill.card ? round2CardText(src.drill.card) : null;
  else if (mission.export === "drill_sheet") text = drillSheetText({ drill: src.drill, rounds: src.rounds, workMap: src.workMap });
  return { lines, text };
}

/** 는 or 은 after a level number read in Sino-Korean (2 이는, 3 삼은, 10 십은). */
function eunNeun(n: number): string {
  return [2, 4, 5, 9].includes(n % 10) ? "는" : "은";
}

/**
 * The end of Level 1: what the learner has, the track, what the next level
 * leaves them with (01-spine-world-0.md, Level 2 goal), one tap to be told
 * when it opens (no XP), and until then the Monday action they already hold:
 * candidate #1 the usual way with the timer (the B1 quest), then the
 * 2라운드 카드 on it.
 * Coordinator pass 2026-11-22: Level 1 now ends on "use the 2라운드 카드 on
 * your real task this week" (the old-way timing run is gone; the work map's
 * hours are the 'before' number), and the order of the four pieces is not
 * graded.
 */
export function LevelEndCard({ end }: { end: LevelEnd }) {
  // Everything above the next level's block is Level 1's own text (its
  // artifacts and this week's action); later levels say only that they are done.
  if (end.level !== 1) {
    return (
      <section className="c-levelend" aria-labelledby="c-levelend-h">
        <h2 id="c-levelend-h" className="c-h">
          레벨 {end.level} 완료
        </h2>
        <NextLevelBlock end={end} />
      </section>
    );
  }
  // 을/를 follows the task name itself, not the quote around it.
  const task = end.candidate1 ? (
    <>
      &apos;{end.candidate1}&apos;{eul(end.candidate1).slice(end.candidate1.length)}
    </>
  ) : (
    "후보 1번을"
  );
  const cardText = end.card ? round2CardText(end.card) : null;
  // What the learner can do this week with what they already hold comes
  // first; the next level's notice follows (review fix pass 2026-11-22).
  return (
    <section className="c-levelend" aria-labelledby="c-levelend-h">
      <h2 id="c-levelend-h" className="c-h">
        레벨 {end.level} 완료. 이번 주에 바로 써 볼 수 있어요
      </h2>
      <p className="c-p">
        워크맵, 점수를 매긴 후보, 1라운드와 2라운드 비교표, 2라운드 카드가 남았어요. 워크맵은 언제든 다시 볼 수
        있어요.
      </p>

      <div className="c-levelnext">
        <h3 className="c-h3">이번 주에 할 일</h3>
        <p className="c-p">지금 가진 것만으로 할 수 있어요.</p>
        <ol className="c-steps">
          <li>
            이번 주에 {task} 할 때 {cardText ? "2라운드 카드를 꺼내세요" : "네 조각을 다 넣어 보세요"}. 예시, 양식, 재료,
            지시 네 조각을 넣고, 지어낸 것을 확인하고, 남는 일을 직접 하면 돼요.
          </li>
          <li>
            시간 기록은 선택이에요. 남길 때는 방식을 &apos;하네스&apos;로 고르세요. &apos;전&apos; 숫자는 워크맵에 적어 둔
            시간이에요.
          </li>
        </ol>
        <div className="flex flex-col gap-2.5">
          {cardText && (
            <>
              <div className="c-acts">
                <CopyButton text={cardText} label="2라운드 카드 복사" failText="아래 텍스트를 길게 눌러 복사하세요" />
              </div>
              <details className="c-details">
                <summary>2라운드 카드 보기</summary>
                <pre className="c-doc">{cardText}</pre>
              </details>
            </>
          )}
          <Link href="/app/lab/time-log?method=harness" className="nb-btn nb-btn-white c-btn">
            시간 기록 열기
          </Link>
          <Link href="/app/lab/work-map" className="nb-btn nb-btn-white c-btn">
            내 워크맵 보기
          </Link>
        </div>
      </div>

      <NextLevelBlock end={end}>
        {end.trackName && (
          <p className="c-p">
            {end.trackFrom === "staff" ? "강사진이 확인한 트랙은 " : "설문으로 추천된 트랙은 "}
            <b>{end.trackName}</b>이에요. 레벨 3까지는 모든 트랙이 함께 가고, 그다음부터 트랙별로 나뉘어요.
          </p>
        )}
        <p className="c-p">
          다음 레벨에서는 {end.candidate1 ? <>후보 1번 &apos;{end.candidate1}&apos;</> : "후보 1번"}에 쓸
          하네스를 만들어요. 하네스는 새로 온 동료에게 건네는 한 장짜리 작업 안내서 같은 거예요.
        </p>
        <p className="c-p">
          끝나면 내 문서 종류에 맞춘 한 장짜리 하네스 2장과, 고친 것을 규칙으로 되돌려 넣기 시작한 교정
          기록이 남아요.
        </p>
      </NextLevelBlock>
    </section>
  );
}

/**
 * The next level's block on the end card: open (or already done) links to
 * it, paid links to its preview with the paid note, 준비 중 keeps the
 * "tell me when it opens" tap. `children` is what the level says about the
 * next one (Level 1's harness text). Without overview data (`end.next`
 * undefined) the next level counts as 준비 중, as before.
 */
function NextLevelBlock({ end, children }: { end: LevelEnd; children?: ReactNode }) {
  if (end.next === null || end.level >= 12) return null;
  const next = end.next?.level ?? end.level + 1;
  const status: LevelStatus = end.next?.status ?? "soon";
  const course = end.next === undefined ? end.course : end.next.course;
  // Level 2's name is known to Level 1's text before its content exists.
  const title = end.next?.title || (end.level === 1 ? "하네스" : "");
  const href = mapHref(next);
  return (
    <div className="c-levelnext">
      <h3 className="c-h3">
        레벨 {next}
        {title ? ` · ${title}` : ""}
      </h3>
      {children}
      {status === "soon" && (
        <>
          <p className="c-p">
            <b>
              레벨 {next}
              {eunNeun(next)} 아직 준비 중이에요.
            </b>{" "}
            여는 날짜는 아직 정해지지 않았어요. 열리면 이 레벨 지도에 바로 나타나요.
          </p>
          {course && <LevelWaitlist course={course} level={next} joined={end.interested} />}
        </>
      )}
      {status === "paid" && (
        <>
          <p className="c-p">
            레벨 {next}
            {eunNeun(next)} 수강 신청을 하신 뒤에 열려요.
          </p>
          <Link href={href} className="nb-btn nb-btn-white c-btn">
            레벨 {next} 미리 보기
          </Link>
        </>
      )}
      {(status === "open" || status === "locked") && (
        <Link href={href} className="nb-btn nb-btn-primary c-btn">
          레벨 {next} 시작하기
        </Link>
      )}
      {status === "done" && (
        <Link href={href} className="nb-btn nb-btn-white c-btn">
          레벨 {next} 보기
        </Link>
      )}
    </div>
  );
}

const COUNT_MS = 900;
const BIT_COLORS = ["#ffd66b", "#8be3c0", "#a8d8ff", "#ffb3c6", "#ff9a7a", "#2f5bff", "#ff4f8b"];
/** 16 clay bits around a circle; fixed jitter so every render is the same. */
const BITS = Array.from({ length: 16 }, (_, k) => {
  const j = (n: number) => ((Math.sin((k + 1) * 12.9898 * n) * 43758.5453) % 1 + 1) % 1; // 0..1
  const a = (k / 16) * Math.PI * 2 + j(1) * 0.3;
  const d = 90 + j(2) * 70;
  return {
    background: BIT_COLORS[k % BIT_COLORS.length],
    "--x": `${Math.round(Math.cos(a) * d)}px`,
    "--y": `${Math.round(Math.sin(a) * d + 40)}px`,
    "--r": `${Math.round(j(3) * 360)}deg`,
    animationDelay: `${(j(4) * 0.15).toFixed(2)}s`,
    width: `${Math.round(8 + j(5) * 8)}px`,
    height: `${Math.round(8 + j(6) * 8)}px`,
  } as CSSProperties;
});

export function RewardScreen({
  mission,
  xp,
  earned,
  parts,
  level,
  newBadges,
  nextMission,
  levelEnd,
  reduced,
  saved = null,
  barHoldsNext = false,
}: {
  mission: MissionContent;
  /** The mission's capped total now. */
  xp: number;
  /** What this visit added (0 on a replay of a finished mission). */
  earned: number;
  parts: Record<XpPart, { got: number; cap: number }>;
  level: LevelProgress;
  /** Badge ids the progress call reported as newly awarded. */
  newBadges: string[];
  nextMission: { id: string; title: string } | null;
  /** After the boss: what comes after the level. */
  levelEnd: LevelEnd | null;
  reduced: boolean;
  /** The drafts the saved lines and the export read. */
  saved?: SavedSource | null;
  /** The player's action bar holds the way on (next mission, else the map): not repeated here. */
  barHoldsNext?: boolean;
}) {
  const { lines: savedLines, text: exportText } = savedOf(mission, saved);
  const [shown, setShown] = useState(reduced ? earned : 0);
  const [barOn, setBarOn] = useState(reduced);

  // XP counts up with an ease-out over 0.9 s; the bar starts filling after
  // the chips have popped in (about 1 s), as on the look board.
  useEffect(() => {
    if (reduced) return;
    const t0 = Date.now();
    const iv = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / COUNT_MS);
      setShown(Math.round(earned * (1 - Math.pow(1 - k, 3))));
      if (k >= 1) clearInterval(iv);
    }, 30);
    const bar = setTimeout(() => setBarOn(true), 1000);
    return () => {
      clearInterval(iv);
      clearTimeout(bar);
    };
  }, [earned, reduced]);

  // The big number is the mission's total; this visit's part of it counts up.
  const value = xp - earned + (reduced ? earned : shown);
  const max = Object.values(mission.caps).reduce((s, n) => s + n, 0);
  // The mission's quest, if any: its time log opens on the quest's own method.
  const questMethod =
    mission.screens
      .flatMap((s) => s.blocks)
      .map((b) => (b.t === "i" && b.i.type === "I8" ? b.i.method : null))
      .find((m) => m !== null) ?? null;
  const hasQuest = questMethod !== null;
  const pct = level.xpMax > 0 ? Math.min(100, Math.round((level.xp / level.xpMax) * 100)) : 0;
  const badges = mission.badges ?? [];

  return (
    <div className={`c-reward flex flex-col gap-4${reduced ? "" : " is-play"}`}>
      {!reduced && (
        <div className="c-bits" aria-hidden>
          {BITS.map((style, k) => (
            <i key={k} style={style} />
          ))}
        </div>
      )}
      <MoaSprite mood="cheer" size={132} className="c-reward-moa" />
      {(savedLines.length > 0 || exportText) && (
        <section className="c-saved" aria-label="저장한 것">
          {savedLines.map((line) => (
            <p key={line} className="c-okline">
              {line}
            </p>
          ))}
          {exportText && (
            <>
              <div className="c-acts">
                <CopyButton text={exportText} label="텍스트로 복사" failText="아래 텍스트를 길게 눌러 복사하세요" />
              </div>
              <details className="c-details">
                <summary>텍스트 보기</summary>
                <pre className="c-doc">{exportText}</pre>
              </details>
            </>
          )}
        </section>
      )}
      <div className="c-big" role="img" aria-label={`이 미션에서 ${max} XP 가운데 ${xp} XP를 받았어요`}>
        <span aria-hidden>{value}</span>
        <small>
          / {max} {mission.xpLabel ?? "XP"}
        </small>
      </div>
      <div className="c-split">
        {Object.entries(mission.caps).map(([part, cap], k) => (
          <span key={part} className="c-xchip" style={{ "--k": k } as CSSProperties}>
            <span>{part}</span>
            <b>
              {Math.min(parts[part]?.got ?? 0, cap)} / {cap}
            </b>
          </span>
        ))}
      </div>
      <div className="c-lvl">
        <span className="c-segs" role="img" aria-label={`레벨 미션 ${level.done}/${level.total}`}>
          {Array.from({ length: level.total }, (_, k) => (
            <i key={k} className={k < level.done ? "is-on" : ""} />
          ))}
        </span>
        <span className="c-small" aria-hidden>
          진행 {level.done}/{level.total}
        </span>
        {mission.nextTitle && <span className="c-small">다음: {mission.nextTitle}</span>}
      </div>
      <div className="c-lvl">
        <div className="c-bar" aria-hidden>
          <i style={{ width: barOn || reduced ? `${pct}%` : 0 }} />
        </div>
        <span className="c-small">
          레벨 전체 {level.xp} / {level.xpMax} XP
        </span>
      </div>
      {badges.map((b) => (
        <div
          key={b.id}
          className={`c-bigbadge${b.tool ? " is-tool" : ""}${reduced ? "" : " c-popin"}`}
          role="status"
        >
          <div className="c-medal" aria-hidden>
            {b.tool ? "카" : "★"}
          </div>
          <div>
            {b.label}
            <small>
              {b.sub ?? (newBadges.includes(b.id) ? "배지를 얻었어요" : "이미 받은 배지예요")}
            </small>
            <small>
              {b.tool
                ? "도구 카드예요. 이 미션에서 쓴 도구와 지킬 규칙을 적어 둔 카드로, 레벨 지도에 모여요."
                : "배지예요. 이 미션에서 결과물을 남겼다는 표시로, 레벨 지도에 모여요."}
            </small>
          </div>
        </div>
      ))}
      <Coach text={mission.coach} avatar={false} />
      {levelEnd && <LevelEndCard end={{ ...levelEnd, card: saved?.drill.card ?? levelEnd.card }} />}
      <div className="flex flex-col gap-2.5">
        {hasQuest && !levelEnd && (
          <Link href={`/app/lab/time-log?method=${questMethod}`} className="nb-btn nb-btn-white c-btn">
            시간 기록 열기
          </Link>
        )}
        {nextMission && !barHoldsNext && (
          <Link href={`/app/course/m/${encodeURIComponent(nextMission.id)}`} className="nb-btn nb-btn-primary c-btn">
            다음 미션: {nextMission.title}
          </Link>
        )}
        {(nextMission || !barHoldsNext) && (
          <Link href={mapHref(mission.level)} className="nb-btn nb-btn-white c-btn">
            레벨 지도로
          </Link>
        )}
      </div>
    </div>
  );
}
