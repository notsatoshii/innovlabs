"use client";

// "Check your mailbox" step, shared by /register and /login. The email may
// hold a link, a code or both (src/lib/supabase/email.ts), so this screen
// serves all of them:
//   - link opened in this browser: the session arrives in the shared cookies;
//     when this tab is looked at again it notices and moves on by itself;
//   - code: typed here, whatever its length;
//   - nothing arrived: spam-folder hint, resend with a countdown, or change
//     the address (a typo is the most common reason).

import { useEffect, useRef, useState } from "react";
import { detectInApp } from "./inapp";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  CODE_MAX,
  CODE_MIN,
  RESEND_SECONDS,
  type EmailSendFailure,
} from "@/lib/supabase/email";

export function sendFailureText(failure: EmailSendFailure, formal: boolean): string {
  if (failure === "busy") {
    // Google sign-in is refused inside KakaoTalk, NAVER and similar webviews.
    const google = detectInApp(navigator.userAgent)
      ? "크롬이나 사파리에서 열어 구글로 계속하시거나"
      : "구글로 계속하시거나";
    return formal
      ? `지금은 메일을 더 보낼 수 없습니다. ${google} 1시간 뒤에 다시 시도해 주세요.`
      : `지금은 메일을 더 보낼 수 없어요. ${google} 1시간 뒤에 다시 시도해 주세요.`;
  }
  return formal
    ? "인증 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요."
    : "인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.";
}

export default function EmailCodeStep({
  email,
  formal = false,
  submitLabel,
  resend,
  onSignedIn,
  onChangeEmail,
  onBusy,
}: {
  email: string;
  /** 합니다체 (학원 path) instead of 해요체. */
  formal?: boolean;
  submitLabel: string;
  resend: () => Promise<EmailSendFailure | null>;
  onSignedIn: () => Promise<void>;
  onChangeEmail: () => void;
  /** Another way in, shown when the sending limit is reached. */
  onBusy?: React.ReactNode;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [limited, setLimited] = useState(false);
  const [wait, setWait] = useState(RESEND_SECONDS);
  const t = (casual: string, polite: string) => (formal ? polite : casual);

  // Signed in through any route: hand over exactly once.
  const handedOver = useRef(false);
  const finish = async () => {
    if (handedOver.current) return;
    handedOver.current = true;
    await onSignedIn();
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  // The link was opened in another tab of this browser: carry on here too.
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const { data } = await supabaseBrowser().auth.getSession();
      if (data.session) await finishRef.current();
    };
    const run = () => void check().catch(() => undefined);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("focus", run);
    return () => {
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener("focus", run);
    };
  }, []);

  const verify = async () => {
    setBusy(true);
    setMessage(null);
    const { error } = await supabaseBrowser().auth.verifyOtp({
      email: email.trim(),
      token: code,
      type: "email",
    });
    if (error) {
      setBusy(false);
      setMessage({
        error: true,
        text: t(
          "코드가 올바르지 않아요. 다시 확인해 주세요.",
          "코드가 올바르지 않습니다. 다시 확인해 주세요.",
        ),
      });
      return;
    }
    await finish();
    setBusy(false);
  };

  const sendAgain = async () => {
    setBusy(true);
    setMessage(null);
    const failure = await resend();
    setBusy(false);
    setLimited(failure === "busy");
    if (failure === "too_soon") {
      // The last email is still good, and so is a code typed from it.
      setWait(RESEND_SECONDS);
      setMessage({
        error: false,
        text: t("조금 전에 보낸 메일을 확인해 주세요.", "조금 전에 보내드린 메일을 확인해 주세요."),
      });
      return;
    }
    if (failure) {
      setMessage({ error: true, text: sendFailureText(failure, formal) });
      return;
    }
    setCode("");
    setWait(RESEND_SECONDS);
    setMessage({
      error: false,
      text: t(
        "새 메일을 보냈어요. 가장 최근 메일을 열어 주세요.",
        "새 메일을 보냈습니다. 가장 최근 메일을 열어 주세요.",
      ),
    });
  };

  return (
    <>
      <p className="mb-3 text-[15px] leading-relaxed text-gray-700">
        <strong className="break-all">{email.trim()}</strong>
        {t(" 주소로 메일을 보냈어요.", " 주소로 메일을 보냈습니다.")}{" "}
        {t(
          "메일 안의 링크를 누르시면 바로 이어져요.",
          "메일 안의 링크를 누르시면 바로 이어집니다.",
        )}
      </p>
      <p className="mb-6 text-sm leading-relaxed text-gray-500">
        {t(
          "제목이 영어로 되어 있을 수 있어요. 몇 분이 지나도 없으면 스팸함도 확인해 주세요.",
          "제목이 영어로 되어 있을 수 있습니다. 몇 분이 지나도 없으면 스팸함도 확인해 주세요.",
        )}
      </p>
      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={`mb-4 text-sm ${message.error ? "text-red-500" : "text-gray-700"}`}
        >
          {message.text}
        </p>
      )}
      {limited && onBusy}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length >= CODE_MIN && !busy) void verify();
        }}
      >
        <label className="block">
          <span className="mb-1.5 block text-sm font-bold text-gray-800">
            메일에 숫자 코드가 있다면
          </span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            // Trimmed here, not by maxLength: a pasted "123 456" must survive.
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, CODE_MAX))}
            placeholder="인증 코드"
            className="nb-input w-full px-4 py-3 text-center text-xl tracking-[0.2em]"
          />
        </label>
        <button
          type="submit"
          disabled={code.length < CODE_MIN || busy}
          className="nb-btn nb-btn-primary mt-4 w-full py-3.5 text-[15px]"
        >
          {busy ? "확인 중…" : submitLabel}
        </button>
      </form>
      <div className="mt-3 flex flex-col gap-1">
        <button
          type="button"
          disabled={wait > 0 || busy}
          onClick={sendAgain}
          className="min-h-11 w-full py-2 text-sm font-bold text-gray-700 disabled:font-normal disabled:text-gray-500"
        >
          {wait > 0 ? `메일 다시 받기 (${wait}초 뒤)` : "메일 다시 받기"}
        </button>
        <button
          type="button"
          onClick={onChangeEmail}
          className="min-h-11 w-full py-2 text-sm text-gray-600"
        >
          이메일 주소 바꾸기
        </button>
      </div>
    </>
  );
}
