"use client";

// True while the on-screen keyboard is open over a text field. The mission's
// sticky action bar steps aside then, so it never covers what the learner is
// typing (review fix pass 2026-11-22). Read from the visual viewport: it
// shrinks under the keyboard on iOS and on Android alike. Without that API
// the bar simply stays.

import { useEffect, useState } from "react";

const KEYBOARD_MIN_PX = 140;
const NOT_TEXT = new Set(["checkbox", "radio", "button", "submit", "range", "file", "color"]);

function typing(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  if (el.tagName === "TEXTAREA") return true;
  return el.tagName === "INPUT" && !NOT_TEXT.has((el as HTMLInputElement).type);
}

export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    // The tallest window seen while nothing is being typed: some browsers
    // shrink the window itself under the keyboard.
    let base = window.innerHeight;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const check = () => {
      const t = typing();
      if (!t) base = window.innerHeight;
      else base = Math.max(base, window.innerHeight);
      setOpen(t && base - vv.height > KEYBOARD_MIN_PX);
    };
    // After a blur the next element takes focus a moment later.
    const later = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(check, 60);
    };
    vv.addEventListener("resize", check);
    document.addEventListener("focusin", later);
    document.addEventListener("focusout", later);
    return () => {
      if (timer) clearTimeout(timer);
      vv.removeEventListener("resize", check);
      document.removeEventListener("focusin", later);
      document.removeEventListener("focusout", later);
    };
  }, []);
  return open;
}
