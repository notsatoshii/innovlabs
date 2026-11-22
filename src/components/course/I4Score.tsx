"use client";

// I4 점수판 연습: score practice rows on the five criteria card (the same
// card as the Work Map, SCORE_CRITERIA). Each criterion is one item: right on
// the first try pays `per` × combo, a wrong tap shows the row's line and
// leaves one more try, which pays `retry`; a second miss reveals the answer.
// Item keys are "<row key>.<criterion 1-5>", "#2" on the retry (score.ts).
//
// Feedback sits inside the row, right above the open criterion (it used to
// float over the next question's buttons), and the one number shown is the
// part's XP as the server paid it (review fix pass 2026-11-22).

import { useState } from "react";
import type { I4Score as I4 } from "@/lib/course/types";
import { SCORE_CRITERIA } from "@/lib/courses/work-map";
import { Rich } from "./Blocks";
import { NetLine, useAward, usePlayer, type InteractionProps } from "./context";

type Cell = { tries: number; wrong: number[]; done: boolean; right: boolean };

export function I4Score({ i, onDone }: InteractionProps<I4>) {
  const { parts, react } = usePlayer();
  const { answer, error, retry } = useAward();
  const [cells, setCells] = useState<Record<string, Cell>>({});
  const [streak, setStreak] = useState(0);
  const [fb, setFb] = useState<{ cls: string; text: string; row: string } | null>(null);

  const total = i.rows.length * 5;
  const resolved = Object.values(cells).filter((c) => c.done).length;
  const finished = resolved === total;

  const tap = (rowIndex: number, crit: number, v: 1 | 2 | 3) => {
    const row = i.rows[rowIndex];
    const key = `${row.key}:${crit}`;
    const cell = cells[key] ?? { tries: 0, wrong: [], done: false, right: false };
    if (cell.done || cell.wrong.includes(v)) return;
    const right = row.answers[crit] === v;
    const tries = cell.tries + 1;
    let next: Cell;
    // Only first tries move the streak, as the server counts it (review P2-2).
    if (right) {
      const s = tries > 1 ? streak : streak + 1;
      const m = s >= 8 ? 3 : s >= 4 ? 2 : 1;
      setStreak(s);
      react(true);
      setFb({ cls: "is-ok", text: `맞아요.${m > 1 && tries === 1 ? ` (콤보 x${m})` : ""}`, row: row.key });
      next = { tries, wrong: cell.wrong, done: true, right: true };
    } else {
      if (tries === 1) setStreak(0);
      react(false);
      setFb({ cls: "is-no", text: row.lines[crit] ?? "다시 보세요.", row: row.key });
      next = { tries, wrong: [...cell.wrong, v], done: tries >= 2, right: false };
    }
    const all = { ...cells, [key]: next };
    setCells(all);
    if (Object.values(all).filter((c) => c.done).length === total) onDone();
    void answer(i.id, v, i.xp.part, `${row.key}.${crit + 1}${tries > 1 ? "#2" : ""}`);
  };

  const part = parts[i.xp.part];
  const combo = streak >= 4 ? `콤보 x${streak >= 8 ? 3 : 2} · ${streak}연속` : streak >= 2 ? `${streak}연속` : "";

  return (
    <div className="flex flex-col gap-3">
      <div className="c-score" aria-live="polite">
        <span>점수 {total}개</span>
        <span className="c-combo">{combo}</span>
        {part && (
          <span>
            {i.xp.part} XP {part.got} / {part.cap}
          </span>
        )}
      </div>
      {i.rows.map((row, ri) => {
        const rowDone = [0, 1, 2, 3, 4].every((k) => cells[`${row.key}:${k}`]?.done);
        const sum = row.answers.reduce((a, b) => a + b, 0);
        // One row at a time, one criterion per step (L1 review 2026-10-21):
        // later rows wait, scored criteria fold to a line, the next one is open.
        const current = i.rows.findIndex((r) => [0, 1, 2, 3, 4].some((k) => !cells[`${r.key}:${k}`]?.done));
        if (current !== -1 && ri > current) return null;
        const step = [0, 1, 2, 3, 4].find((k) => !cells[`${row.key}:${k}`]?.done);
        return (
          <div key={row.key} className="c-sc">
            <div className="c-schead">
              <b>{row.title}</b>
              <span className="c-sum">
                {rowDone ? sum : "–"}
                <small>/15</small>
              </span>
            </div>
            {!rowDone && (
              <div className="c-fact">
                <Rich text={row.fact} />
              </div>
            )}
            {!rowDone && step !== undefined && (
              <p className="c-small" aria-live="polite">
                기준 {step + 1} / 5
              </p>
            )}
            {SCORE_CRITERIA.map((c, k) => {
              const cell = cells[`${row.key}:${k}`];
              // The open criterion comes after the feedback, below.
              if (cell?.done) {
                return (
                  <p key={c.key} className="c-small">
                    {k + 1}. {c.label} · {row.answers[k]}점{cell.right ? " ✓" : ""}
                  </p>
                );
              }
              return null;
            })}
            {fb && fb.row === row.key && (
              <div className={`c-fb ${fb.cls}`} role="status">
                {fb.text}
              </div>
            )}
            {step !== undefined && (
              <div className="c-crit">
                <span className="c-n" id={`${i.id}-${row.key}-${step}`}>
                  {step + 1}. {SCORE_CRITERIA[step].label}
                </span>
                <div className="c-tri" role="group" aria-labelledby={`${i.id}-${row.key}-${step}`}>
                  {([3, 2, 1] as const).map((v) => {
                    const wrong = !!cells[`${row.key}:${step}`]?.wrong.includes(v);
                    return (
                      <button
                        key={v}
                        type="button"
                        className={wrong ? "is-wrong" : ""}
                        disabled={wrong}
                        onClick={() => tap(ri, step, v)}
                      >
                        <b>{v}</b>
                        {SCORE_CRITERIA[step].options[v - 1]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {rowDone && (
              <div className="c-okline">{sum >= 13 ? "유력한 후보" : sum < 10 ? "아직 아니에요" : "후보가 될 수 있어요"}</div>
            )}
          </div>
        );
      })}
      {finished && (
        <div className="c-reveal" role="status">
          <Rich text={i.end} />
        </div>
      )}
      <NetLine error={error} onRetry={() => void retry()} />
    </div>
  );
}
