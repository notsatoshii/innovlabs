/** Accept only a same-origin relative path: "/report" yes, "//evil.com" and "https://…" no. */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return null;
  try {
    const base = "https://app.invalid";
    const url = new URL(raw, base);
    return url.origin === base ? url.pathname + url.search : null;
  } catch {
    return null;
  }
}
