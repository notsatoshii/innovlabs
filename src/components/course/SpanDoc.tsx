"use client";

// A document split into sentences, each optionally tappable (I2 difference
// marks, I3 spot the error, the B1 invention find, the skip test). Sentences
// end at . ! ? followed by a space or the end of the line; a line that starts
// with "1)" … opens a section, which the I3 hint highlights.
//
// Two or more `| … |` lines in a row are shown as a table (review fix pass
// 2026-11-22: they used to show as rows of pipes). A table row is one
// tappable unit, exactly the segment its line was before, so what a tap
// sends and how it is checked do not change.

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { ROW_RE, RULE_RE, cells } from "./PastedText";

export interface Segment {
  index: number;
  text: string;
  /** Leading spaces kept outside the tappable span. */
  lead: string;
  section: string;
  newline?: boolean;
}

export function segments(doc: string): Segment[] {
  const out: Segment[] = [];
  let section = "";
  let index = 0;
  const lines = doc.split("\n");
  lines.forEach((line, li) => {
    const m = /^\s*(\d+\)|■)/.exec(line);
    if (m) section = `${li}:${m[1]}`;
    let buf = "";
    const flush = () => {
      if (!buf) return;
      const lead = /^\s*/.exec(buf)?.[0] ?? "";
      out.push({ index: index++, text: buf.slice(lead.length), lead, section });
      buf = "";
    };
    for (let i = 0; i < line.length; i++) {
      buf += line[i];
      if (".!?".includes(line[i]) && (i === line.length - 1 || line[i + 1] === " ")) flush();
    }
    flush();
    if (li < lines.length - 1) out.push({ index: -1, text: "", lead: "", section, newline: true });
  });
  return out;
}

/** The segment whose text contains `needle` (whitespace-insensitive). */
export function findSegment(segs: Segment[], needle: string): Segment | undefined {
  const n = squash(needle);
  if (!n) return undefined;
  return segs.find((s) => !s.newline && s.text && (squash(s.text).includes(n) || n.includes(squash(s.text))));
}

/**
 * A long document shown by its first lines with 더 보기 (M1.2 s3 and the skip
 * test print two samples of about 400 characters each). `forceOpen` opens it
 * for good, e.g. once marks inside it must be seen.
 */
export function Fold({ long, forceOpen = false, children }: { long: boolean; forceOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!long) return <>{children}</>;
  const shown = open || forceOpen;
  return (
    <div className={`c-fold${shown ? " is-open" : ""}`}>
      {children}
      {!forceOpen && (
        <button type="button" className="c-sbtn" aria-expanded={shown} onClick={() => setOpen((o) => !o)}>
          {shown ? "접기" : "더 보기"}
        </button>
      )}
    </div>
  );
}

export function squash(s: string): string {
  return s.replace(/\s+/g, "");
}

export function SpanDoc({
  text,
  classOf,
  onTap,
  label,
}: {
  text: string;
  /** Extra class per segment: is-hit, is-miss, is-zone, is-mark, is-chosen. */
  classOf?: (seg: Segment) => string;
  /** Omit for a read-only document. */
  onTap?: (seg: Segment) => void;
  label?: string;
}) {
  const segs = segments(text);
  const onKey = (e: KeyboardEvent, seg: Segment) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onTap?.(seg);
    }
  };
  // The instruction goes in a line screen readers read; aria-label on <pre>
  // is not announced (review P2-9).
  const span = (seg: Segment, k: number | string) => {
    const cls = classOf?.(seg) ?? "";
    if (!onTap || !seg.text.trim()) {
      return (
        <span key={k} className={cls}>
          {seg.lead}
          {seg.text}
        </span>
      );
    }
    return (
      <span key={k}>
        {seg.lead}
        <span role="button" tabIndex={0} className={cls} onClick={() => onTap(seg)} onKeyDown={(e) => onKey(e, seg)}>
          {seg.text}
        </span>
      </span>
    );
  };

  // The segments by line, next to the line as written (for the table test).
  const raw = text.split("\n");
  const byLine: Segment[][] = [[]];
  for (const seg of segs) {
    if (seg.newline) byLine.push([]);
    else byLine[byLine.length - 1].push(seg);
  }

  const out: ReactNode[] = [];
  for (let li = 0; li < raw.length; ) {
    let end = li;
    while (end < raw.length && ROW_RE.test(raw[end])) end++;
    if (end - li >= 2) {
      const rows = [];
      for (let r = li; r < end; r++) if (!RULE_RE.test(raw[r])) rows.push(r);
      out.push(
        <div key={`t${li}`} className="c-tablewrap">
          <table className="c-ptable">
            <tbody>
              {rows.map((r, n) => {
                const line = byLine[r] ?? [];
                const seg = line.length === 1 ? line[0] : null;
                const texts = cells(raw[r]);
                // A line the sentence split cut in two stays one cell of spans.
                if (!seg) {
                  return (
                    <tr key={r}>
                      <td colSpan={99}>{line.map((s, k) => span(s, k))}</td>
                    </tr>
                  );
                }
                const cls = classOf?.(seg) ?? "";
                const tap = onTap && seg.text.trim() ? { role: "button", tabIndex: 0, onClick: () => onTap(seg), onKeyDown: (e: KeyboardEvent) => onKey(e, seg) } : {};
                return (
                  <tr key={r} className={cls} {...tap}>
                    {texts.map((cell, c) =>
                      n === 0 ? <th key={c}>{cell}</th> : <td key={c} className={/\S{17}/.test(cell) ? "is-long" : undefined}>{cell}</td>,
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>,
      );
      li = end;
    } else {
      const start = li;
      // Plain lines up to the next table (or the end).
      while (li < raw.length) {
        let e2 = li;
        while (e2 < raw.length && ROW_RE.test(raw[e2])) e2++;
        if (e2 - li >= 2) break;
        li++;
      }
      const lines = [];
      for (let r = start; r < li; r++) {
        if (r > start) lines.push("\n");
        lines.push(...(byLine[r] ?? []).map((s, k) => span(s, `${r}-${k}`)));
      }
      out.push(
        <div key={`p${start}`} className="c-doc-text">
          {lines}
        </div>,
      );
    }
  }

  return (
    <>
      {label && <span className="sr-only">{label}</span>}
      <div className="c-doc" tabIndex={onTap ? undefined : 0}>
        {out}
      </div>
    </>
  );
}
