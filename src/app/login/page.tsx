"use client";

// Returning-user sign in (Phase 1a). Google live; Kakao greyed behind
// NEXT_PUBLIC_AUTH_KAKAO=1; email code as the fallback.
//
// Inside an in-app browser (KakaoTalk, NAVER, Instagram, ...; review finding
// P0-5) Google refuses to sign in, so there the email code leads and the page
// offers to reopen itself in the phone's own browser.
//
// Login never creates accounts (shouldCreateUser: false): new people go
// through the 10분 진단 first, and registration happens after the teaser
// (CLAUDE.md rule 3). /app/layout.tsx sends accounts without a profile to
// /start, so this page only needs to get the session established.

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { COMPACT, ClayRow } from "@/components/ClayRow";
import { useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/auth/next";
import { sendSignInEmail } from "@/lib/supabase/email";
import EmailCodeStep, { sendFailureText } from "@/app/register/_lib/EmailCodeStep";
import { useInApp } from "@/app/register/_lib/inapp";
import ExternalBrowser from "@/app/register/_lib/ExternalBrowser";

type Step = "method" | "email" | "code";

const KAKAO_LIVE = process.env.NEXT_PUBLIC_AUTH_KAKAO === "1";
const DEFAULT_AFTER_LOGIN = "/app/profile";

function LoginFlow() {
  const params = useSearchParams();
  // Where to land after sign-in: the page that sent the visitor here (e.g.
  // /report), or the profile tab.
  const AFTER_LOGIN = safeNextPath(params.get("next")) ?? DEFAULT_AFTER_LOGIN;

  const [step, setStep] = useState<Step>("method");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mailLimited, setMailLimited] = useState(false);
  const [unknownUser, setUnknownUser] = useState(false);
  // KakaoTalk, NAVER, Instagram, ... webview, or null in a real browser.
  const inApp = useInApp();

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  // OAuth failures land back here with ?error=auth.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (params.get("error") === "auth") {
      setErrorMsg("로그인에 실패했어요. 다시 시도해 주세요.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  const oauth = async (provider: "google" | "kakao") => {
    setBusy(true);
    setErrorMsg(null);
    setUnknownUser(false);
    const { error } = await supabaseBrowser().auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(AFTER_LOGIN)}`,
      },
    });
    if (error) {
      setBusy(false);
      setErrorMsg("로그인 창을 열지 못했어요. 다시 시도해 주세요.");
    }
    // On success the browser navigates away.
  };

  // Shown right where the email could not be sent.
  const otherWay = inApp ? (
    <div className="mb-6">
      <ExternalBrowser inApp={inApp} getUrl={async () => `${window.location.origin}/login`} purpose="login" />
    </div>
  ) : (
    <button
      type="button"
      disabled={busy}
      onClick={() => oauth("google")}
      className="nb-btn nb-btn-white mb-6 w-full py-3.5 text-[15px]"
    >
      구글로 계속하기
    </button>
  );

  // --- method, inside an in-app browser: email code first ---
  if (step === "method" && inApp) {
    return (
      <Shell title="다시 오셨네요" eyebrow="로그인">
        <p className="nb-flat mb-6 bg-[var(--nb-yellow)] px-4 py-3 text-sm leading-relaxed">
          {inApp.label} 안에서는 구글 로그인이 열리지 않아, 이메일로 로그인하시는 게 가장 빨라요.
        </p>
        {errorMsg && <ErrorLine msg={errorMsg} />}
        <div className="flex flex-col gap-3">
          <PrimaryButton
            disabled={busy}
            onClick={() => {
              setErrorMsg(null);
              setStep("email");
            }}
          >
            이메일로 로그인하기
          </PrimaryButton>
          {KAKAO_LIVE && (
            <button
              type="button"
              disabled={busy}
              onClick={() => oauth("kakao")}
              className="nb-btn w-full bg-[#FEE500] py-3.5 text-[15px]"
            >
              카카오로 계속하기
            </button>
          )}
        </div>
        <p className="mt-5 text-sm leading-relaxed text-gray-500">
          처음이시라면{" "}
          <Link href="/start" className="font-bold text-[var(--nb-ink)] underline underline-offset-4">
            10분 진단
          </Link>
          부터 시작해 주세요.
        </p>
        <ExternalBrowser
          inApp={inApp}
          getUrl={async () => `${window.location.origin}/login`}
          purpose="login"
        />
      </Shell>
    );
  }

  // --- method: Google / Kakao / email ---
  if (step === "method") {
    return (
      <Shell title="다시 오셨네요" eyebrow="로그인">
        <p className="mb-8 text-sm leading-relaxed text-gray-500">
          처음이시라면{" "}
          <Link href="/start" className="font-bold text-[var(--nb-ink)] underline underline-offset-4">
            10분 진단
          </Link>
          부터 시작해 주세요. 진단을 마치고 등록하시면 그다음부터는 여기서 바로 로그인하실 수 있어요.
        </p>
        {errorMsg && <ErrorLine msg={errorMsg} />}
        <div className="flex flex-col gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => oauth("google")}
            className="nb-btn nb-btn-white w-full py-3.5 text-[15px]"
          >
            구글로 계속하기
          </button>
          {KAKAO_LIVE ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => oauth("kakao")}
              className="nb-btn w-full bg-[#FEE500] py-3.5 text-[15px]"
            >
              카카오로 계속하기
            </button>
          ) : (
            <div className="relative">
              <button
                type="button"
                disabled
                aria-disabled
                className="nb-btn nb-disabled w-full bg-[#FEE500] py-3.5 text-[15px]"
              >
                카카오로 계속하기
              </button>
              <span className="nb-sticker absolute -top-2 right-3">준비 중</span>
            </div>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setErrorMsg(null);
              setStep("email");
            }}
            className="w-full py-2.5 text-sm text-gray-500"
          >
            이메일로 로그인하기
          </button>
        </div>
      </Shell>
    );
  }

  // --- email entry (OTP request, existing accounts only) ---
  if (step === "email") {
    const sendCode = async () => {
      setBusy(true);
      setErrorMsg(null);
      setUnknownUser(false);
      const failure = await sendSignInEmail({ email, createUser: false, next: AFTER_LOGIN });
      setBusy(false);
      setMailLimited(failure === "busy");
      if (failure === "unknown_user") {
        setUnknownUser(true);
        return;
      }
      // too_soon: an email went out within the last minute; it is still good.
      if (failure && failure !== "too_soon") {
        setErrorMsg(sendFailureText(failure, false));
        return;
      }
      setStep("code");
    };
    return (
      <Shell title="이메일로 로그인하기" eyebrow="로그인">
        <p className="mb-6 text-sm leading-relaxed text-gray-500">
          등록하신 이메일 주소로 로그인 메일을 보내드려요.
        </p>
        {errorMsg && <ErrorLine msg={errorMsg} />}
        {errorMsg && mailLimited && otherWay}
        {unknownUser && (
          <div className="nb-flat mb-5 bg-[var(--nb-yellow)] px-4 py-3 text-sm leading-relaxed">
            <p className="mb-1 font-bold">이 이메일로 등록된 계정이 없어요.</p>
            <p>
              먼저 10분 진단을 완료하고 등록해 주세요.{" "}
              <Link href="/start" className="font-bold underline underline-offset-4">
                진단 시작하기
              </Link>
            </p>
          </div>
        )}
        <input
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setUnknownUser(false);
          }}
          placeholder="이메일 주소"
          className="nb-input w-full px-4 py-3 text-base"
        />
        <div className="mt-6 flex flex-col gap-2">
          <PrimaryButton disabled={!emailValid || busy} onClick={sendCode}>
            {busy ? "발송 중…" : "로그인 메일 받기"}
          </PrimaryButton>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setUnknownUser(false);
              setStep("method");
            }}
            className="w-full py-2 text-sm text-gray-600"
          >
            다른 방법으로 로그인하기
          </button>
        </div>
      </Shell>
    );
  }

  // --- email sent: link or code ---
  return (
    <Shell title="메일함을 확인해 주세요" eyebrow="로그인">
      <EmailCodeStep
        email={email}
        submitLabel="로그인"
        onBusy={otherWay}
        resend={() => sendSignInEmail({ email, createUser: false, next: AFTER_LOGIN })}
        onSignedIn={async () => {
          // A full load re-renders the header with the new session; accounts
          // without a profile are sent on by the app layout.
          window.location.assign(AFTER_LOGIN);
        }}
        onChangeEmail={() => {
          setErrorMsg(null);
          setStep("email");
        }}
      />
    </Shell>
  );
}

// --- layout helpers (same shape as /register) ---

function Shell({
  title,
  eyebrow,
  children,
}: {
  title: string;
  eyebrow?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-6 py-16">
      <ClayRow items={COMPACT} />
      {eyebrow && <p className="nb-accent mb-2 text-sm font-extrabold">{eyebrow}</p>}
      <h1 className="mb-4 text-2xl font-extrabold leading-snug tracking-tight">{title}</h1>
      {children}
    </main>
  );
}

function PrimaryButton({
  children,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="nb-btn nb-btn-primary w-full py-3.5 text-[15px]"
    >
      {children}
    </button>
  );
}

function ErrorLine({ msg }: { msg: string }) {
  return <p className="mb-4 text-sm text-red-500">{msg}</p>;
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginFlow />
    </Suspense>
  );
}
