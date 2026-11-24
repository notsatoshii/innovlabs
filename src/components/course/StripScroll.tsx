"use client";

// Scrolls the level strip so the current chip is in view (a far-right level
// at 375 px). Moves the strip only, never the page. Renders nothing.

import { useEffect, useRef } from "react";

export function StripScroll() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const strip = ref.current?.parentElement?.querySelector<HTMLElement>(".c-lvstrip");
    const chip = strip?.querySelector<HTMLElement>(".c-lvchip.is-current");
    if (!strip || !chip) return;
    const c = chip.getBoundingClientRect();
    const s = strip.getBoundingClientRect();
    const left = strip.scrollLeft + (c.left - s.left) - (strip.clientWidth - c.width) / 2;
    strip.scrollLeft = Math.max(0, left);
  }, []);
  return <span ref={ref} hidden />;
}
