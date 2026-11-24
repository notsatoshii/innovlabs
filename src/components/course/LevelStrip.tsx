// The way between levels on /app/course: twelve chips (number, title when
// known, state) that scroll sideways inside their row, and the card a level
// shows when it does not play yet (locked, paid, 준비 중). Server-safe: plain
// links, no client state.

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { LevelStatus } from "@/lib/course/levels";
import type { LevelPreview } from "@/lib/course/access";
import { LockIcon } from "./LevelMap";

export interface StripLevel {
  level: number;
  title: string;
  status: LevelStatus;
}

const STATE_LABEL: Record<LevelStatus, string> = {
  done: "완료",
  open: "열림",
  locked: "잠김",
  paid: "수강 신청",
  soon: "준비 중",
};

/** 은 or 는 after a level number read in Sino-Korean (2 이는, 3 삼은, 10 십은). */
export function eunNeun(n: number): string {
  return [2, 4, 5, 9].includes(n % 10) ? "는" : "은";
}

/** 을 or 를 after a level number read in Sino-Korean (2 이를, 3 삼을, 10 십을). */
export function eulReul(n: number): string {
  return [2, 4, 5, 9].includes(n % 10) ? "를" : "을";
}

export function LevelStrip({ levels, current }: { levels: StripLevel[]; current: number }) {
  return (
    <nav aria-label="레벨">
      <ol className="c-lvstrip">
        {levels.map((l) => (
          <li key={l.level}>
            <Link
              href={`/app/course?level=${l.level}`}
              className={`c-lvchip is-${l.status}${l.level === current ? " is-current" : ""}`}
              aria-current={l.level === current ? "page" : undefined}
              aria-label={`레벨 ${l.level}${l.title ? ` ${l.title}` : ""}, ${STATE_LABEL[l.status]}`}
            >
              <b>레벨 {l.level}</b>
              {l.title && <span className="c-lvname">{l.title}</span>}
              <span className="c-lvstate">{STATE_LABEL[l.status]}</span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** A level's mission titles, shown locked (the paid and locked cards). */
function PreviewPath({ preview }: { preview: LevelPreview }) {
  return (
    <ul className="c-path" aria-label="이 레벨의 미션">
      {preview.missions.map((m, k) => (
        <li key={m.id} className={`c-node is-locked${m.boss ? " is-boss" : ""}`} style={{ "--k": k } as CSSProperties}>
          <span className="c-dot" aria-hidden>
            <LockIcon />
          </span>
          <span className="c-lbl">
            <span className="c-t">{m.title}</span>
            <span className="c-s">{[m.boss ? "보스" : null, m.minutes ? `⏱ ${m.minutes}분` : null].filter(Boolean).join(" · ")}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The page around a level that does not play yet: header, strip, note and its card. */
export function LevelGate({
  level,
  status,
  kicker,
  preview,
  strip,
  note,
  paidNote,
}: {
  level: number;
  status: Exclude<LevelStatus, "open" | "done">;
  kicker: string;
  preview: LevelPreview | null;
  strip: ReactNode;
  note: string | null;
  /** The paid wording (NOTES.paid on the page, said of a level). */
  paidNote: string;
}) {
  const title = preview?.title ?? "";
  let card: ReactNode;
  if (status === "paid") {
    card = (
      <section className="c-lvgate" aria-labelledby="c-lvgate-h">
        <h2 id="c-lvgate-h" className="c-lvgate-h">
          <LockIcon /> 수강 신청 후 열려요
        </h2>
        <p className="c-p">{paidNote}</p>
      </section>
    );
  } else if (status === "locked") {
    card = (
      <section className="c-lvgate" aria-labelledby="c-lvgate-h">
        <h2 id="c-lvgate-h" className="c-lvgate-h">
          <LockIcon /> 아직 잠겨 있어요
        </h2>
        <p className="c-p">
          앞 레벨을 먼저 끝내 주세요. 레벨 {level - 1}
          {eulReul(level - 1)} 끝내면 열려요.
        </p>
        <Link href={`/app/course?level=${level - 1}`} className="nb-btn nb-btn-white c-btn">
          레벨 {level - 1} 보기
        </Link>
      </section>
    );
  } else {
    card = (
      <section className="c-lvgate" aria-labelledby="c-lvgate-h">
        <h2 id="c-lvgate-h" className="c-lvgate-h">
          준비 중
        </h2>
        <p className="c-p">
          <b>
            레벨 {level}
            {eunNeun(level)} 아직 준비 중이에요.
          </b>{" "}
          여는 날짜는 아직 정해지지 않았어요. 열리면 이 레벨 지도에 바로 나타나요.
        </p>
      </section>
    );
  }

  return (
    <main className="c-root">
      <header className="c-map-hdr">
        <Link href="/app/courses" className="self-start py-1 text-sm font-bold underline underline-offset-4">
          ← 코스로
        </Link>
        <p className="c-kicker">{kicker}</p>
        <h1 className="text-[28px] leading-tight">
          레벨 {level}
          {title ? ` · ${title}` : ""}
        </h1>
        {preview?.goal && <p className="c-small">{preview.goal}</p>}
      </header>
      {strip}
      {note && (
        <p className="c-note" role="status">
          {note}
        </p>
      )}
      {card}
      {status !== "soon" && preview && preview.missions.length > 0 && <PreviewPath preview={preview} />}
    </main>
  );
}
