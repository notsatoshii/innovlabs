// Teaching pictures drawn from the mission's own data (2026-12-29): before
// this, a screen's picture waited for a produced video and showed nothing.
// Real text on every part (never colour alone), so a screen reader reads the
// same thing, and no asset to load.

import type { VizBlock } from "@/lib/course/types";
import { Rich } from "./Blocks";

const WHO = { me: "나", ai: "AI" } as const;

export function Viz({ block }: { block: VizBlock }) {
  return (
    <figure className="c-viz">
      {block.title && <p className="c-viz-h">{block.title}</p>}
      <Picture block={block} />
      {block.caption && (
        <figcaption className="c-small">
          <Rich text={block.caption} />
        </figcaption>
      )}
    </figure>
  );
}

function Picture({ block }: { block: VizBlock }) {
  switch (block.kind) {
    case "bars": {
      const max = Math.max(...block.rows.map((r) => r.value), 1);
      return (
        <ul className="c-vbars">
          {block.rows.map((r, k) => (
            <li key={k}>
              <span className="c-vbars-t">
                <span>{r.label}</span>
                <b>{r.shown}</b>
              </span>
              <span className="c-vbars-track" aria-hidden>
                <i
                  className={`is-${r.tone ?? "plain"}`}
                  style={{ width: `${Math.max(3, (r.value / max) * 100)}%`, animationDelay: `${k * 180}ms` }}
                />
              </span>
            </li>
          ))}
        </ul>
      );
    }
    case "steps":
      return (
        <ol className="c-vsteps">
          {block.items.map((s, k) => (
            <li key={k} className={s.who ? `is-${s.who}` : undefined}>
              <span className="c-vsteps-n" aria-hidden>
                {k + 1}
              </span>
              <span className="c-vsteps-b">
                <b>
                  {s.label}
                  {s.who && <span className="c-vsteps-w">{WHO[s.who]}</span>}
                </b>
                {s.sub && <small>{s.sub}</small>}
              </span>
            </li>
          ))}
        </ol>
      );
    case "chat":
      return (
        <ul className="c-vchat">
          {block.lines.map((l, k) => (
            <li key={k} className={`is-${l.from}`}>
              <span className="c-vchat-w">{WHO[l.from]}</span>
              <span className="c-vchat-b">
                <Rich text={l.text} />
              </span>
            </li>
          ))}
        </ul>
      );
    case "compare":
      return (
        <div className="c-vcmp">
          {([block.before, block.after] as const).map((side, k) => (
            <div key={k} className={k === 0 ? "is-before" : "is-after"}>
              <b>{side.label}</b>
              <ul>
                {side.lines.map((line, n) => (
                  <li key={n}>
                    <Rich text={line} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      );
    case "page":
      return (
        <dl className="c-vpage">
          {block.rows.map((r, k) => (
            <div key={k}>
              <dt>{r.k}</dt>
              <dd>
                <Rich text={r.v} />
              </dd>
            </div>
          ))}
        </dl>
      );
  }
}
