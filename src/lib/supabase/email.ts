// Sign-in emails, shared by /register and /login.
//
// Two rules learned from real sign-ups (2026-12-29):
//   1. The email may hold a link, a code, or both: that depends on the
//      template in the Supabase dashboard. The app has to work with either.
//   2. The link is often opened in ANOTHER browser (the NAVER or Gmail app, a
//      phone while the survey was on a PC). A PKCE link only works in the
//      browser that asked for it, so these emails are requested with the
//      implicit flow: the link brings the session to /auth/confirm itself.
//
// The return address also names the stored survey row, so the person carries
// on with their finished diagnosis instead of being asked to do it again.

import { createClient, type AuthError } from "@supabase/supabase-js";

/** Digits of the emailed code: the project setting decides (6 to 10). */
export const CODE_MIN = 6;
export const CODE_MAX = 10;
/** Supabase refuses a second email to the same address inside a minute. */
export const RESEND_SECONDS = 60;

export type EmailSendFailure = "unknown_user" | "too_soon" | "busy" | "failed";

// The address this browser asked an email for. /auth/confirm signs in without a
// question only for that address: anyone can craft a link that carries THEIR
// session, and a visitor must not end up in a stranger's account unnoticed.
const REQUESTED_KEY = "signin_requested_v1";
const REQUESTED_TTL_MS = 24 * 60 * 60 * 1000;

function rememberRequest(email: string): void {
  try {
    localStorage.setItem(
      REQUESTED_KEY,
      JSON.stringify({ email: email.trim().toLowerCase(), expiresAt: Date.now() + REQUESTED_TTL_MS }),
    );
  } catch {
    // blocked storage: /auth/confirm asks instead
  }
}

export function requestedHere(email: string): boolean {
  try {
    const r = JSON.parse(localStorage.getItem(REQUESTED_KEY) ?? "null");
    return r?.expiresAt > Date.now() && r.email === email.trim().toLowerCase();
  } catch {
    return false;
  }
}

/** A client that keeps nothing: used to ask for an email and to redeem its link. */
export function transientClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        flowType: "implicit",
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: "innovlabs-mailer",
      },
    },
  );
}

function classify(error: AuthError): EmailSendFailure {
  if (
    error.code === "otp_disabled" ||
    error.code === "signup_disabled" ||
    error.code === "user_not_found" ||
    /signups? not allowed/i.test(error.message)
  ) {
    return "unknown_user";
  }
  // Per-address cooldown ("… only request this after 42 seconds").
  if (/after \d+ seconds?/i.test(error.message)) return "too_soon";
  // The whole project's hourly allowance is used up: waiting a moment is no
  // help, so the caller offers another way in.
  if (error.code === "over_email_send_rate_limit" || error.status === 429) return "busy";
  return "failed";
}

/** Send the email. Resolves to null when sent, or to why it was not. */
export async function sendSignInEmail(opts: {
  email: string;
  createUser: boolean;
  /** Same-origin path the link should end on, e.g. "/register?step=details". */
  next: string;
  /** Kept on a newly created account (see surveyHandoffOf in backup.ts). */
  data?: Record<string, unknown>;
}): Promise<EmailSendFailure | null> {
  // Its own client: no stored session, and not the PKCE flow of client.ts.
  const mailer = transientClient();
  try {
    rememberRequest(opts.email);
    const { error } = await mailer.auth.signInWithOtp({
      email: opts.email.trim(),
      options: {
        shouldCreateUser: opts.createUser,
        emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(opts.next)}`,
        ...(opts.data ? { data: opts.data } : {}),
      },
    });
    return error ? classify(error) : null;
  } catch {
    return "failed";
  }
}
