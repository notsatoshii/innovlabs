// Unfinished survey answers, for both paths. sessionStorage alone dies with
// the tab: closing a KakaoTalk window in question 12 lost ten minutes of
// answers. A copy in localStorage lives 24 hours, like the finished survey's
// (backup.ts), and nothing here is sent anywhere.

const TTL_MS = 24 * 60 * 60 * 1000;

export function readDraft<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
    const kept = JSON.parse(window.localStorage.getItem(key) ?? "null") as { expiresAt: number; draft: T } | null;
    if (!kept) return null;
    if (kept.expiresAt > Date.now()) return kept.draft;
    window.localStorage.removeItem(key);
  } catch {
    // unreadable or blocked storage: treat as no draft
  }
  return null;
}

export function writeDraft(key: string, draft: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(draft));
    window.localStorage.setItem(key, JSON.stringify({ expiresAt: Date.now() + TTL_MS, draft }));
  } catch {
    // non-fatal: the flow keeps working in memory
  }
}

export function removeDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key);
    window.localStorage.removeItem(key);
  } catch {
    // non-fatal
  }
}
