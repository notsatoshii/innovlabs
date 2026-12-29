/**
 * Accept only a same-origin relative path: "/report" yes, "//evil.com" and
 * "https://…" no. The normalised result is checked too: "/.//evil.com" passes
 * the first test but resolves to "//evil.com", which a browser reads as a host.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/")) return null;
  try {
    const base = "https://app.invalid";
    const url = new URL(raw, base);
    const path = url.pathname + url.search + url.hash;
    if (url.origin !== base || !/^\/(?![\/\\])/.test(path)) return null;
    return new URL(path, base).origin === base ? path : null;
  } catch {
    return null;
  }
}
