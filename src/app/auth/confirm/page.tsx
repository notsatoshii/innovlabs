"use client";

// Landing page of the link in a sign-in email (src/lib/supabase/email.ts).
// Supabase puts the new session, or an error, in the part after "#", which
// never reaches the server; that is why this is a page and not a route.
//
//   #access_token=…&refresh_token=…  → store the session, go on to ?next=
//   #error_code=otp_expired…         → say so, offer a new email
//   ?token_hash=…                    → one tap, then redeem it here. For an
//     email template that links to this page directly: a mail scanner that
//     opens every link cannot use it up, because only the tap spends it.
//
// A session is taken without a question only when this browser asked for that
// address's email and nobody else is signed in. Otherwise the page names the
// account first: a link can carry somebody else's session.

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { AuthError } from "@supabase/supabase-js";
import { COMPACT, ClayRow } from "@/components/ClayRow";
import { safeNextPath } from "@/lib/auth/next";
import { supabaseBrowser } from "@/lib/supabase/client";
import { requestedHere, transientClient } from "@/lib/supabase/email";

const DEFAULT_NEXT = "/register?step=details";

type Tokens = { access_token: string; refresh_token: string };
type View =
  | { at: "working" }
  | { at: "tap" } // ?token_hash: wait for the person
  | { at: "ask"; email: string } // whose account this link opens
  | { at: "offline" } // the network failed; the link may still be good
  | { at: "expired" };

/** Where to ask for a new email: the same page, without skipping its steps. */
function retryPath(next: string): string {
  const url = new URL(next, "https://app.invalid");
  if (url.pathname !== "/register") return `/login?next=${encodeURIComponent(next)}`;
  url.searchParams.delete("step");
  return url.pathname + url.search;
}

/** The address inside an access token. Display only: setSession() verifies the token itself. */
function emailOf(token: string): string {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(part), (c) => c.charCodeAt(0));
    const email = JSON.parse(new TextDecoder().decode(bytes)).email;
    return typeof email === "string" ? email : "";
  } catch {
    return "";
  }
}

const isNetwork = (e: AuthError) => e.name === "AuthRetryableFetchError" || (e.status ?? 0) >= 500;

function ConfirmFlow() {
  const params = useSearchParams();
  const next = safeNextPath(params.get("next")) ?? DEFAULT_NEXT;
  const formal = new URL(next, "https://app.invalid").searchParams.get("p") === "hagwon";
  const t = (casual: string, polite: string) => (formal ? polite : casual);
  const [view, setView] = useState<View>({ at: "working" });
  // Kept in memory, so a dropped connection does not cost the person the link.
  const tokens = useRef<Tokens | null>(null);
  const tokenHash = useRef<string | null>(null);

  const accept = async () => {
    setView({ at: "working" });
    try {
      const { error } = await supabaseBrowser().auth.setSession(tokens.current!);
      if (error) return setView({ at: isNetwork(error) ? "offline" : "expired" });
      // A full load, so the header and the layouts see the new session.
      window.location.replace(next);
    } catch {
      setView({ at: "offline" });
    }
  };

  const receive = async (received: Tokens) => {
    tokens.current = received;
    const email = emailOf(received.access_token);
    const { data } = await supabaseBrowser().auth.getSession();
    const current = data.session?.user.email?.toLowerCase();
    const known = current ? current === email.toLowerCase() : requestedHere(email);
    if (known) await accept();
    else setView({ at: "ask", email });
  };

  const redeem = async () => {
    setView({ at: "working" });
    try {
      const { data, error } = await transientClient().auth.verifyOtp({
        token_hash: tokenHash.current!,
        type: "email",
      });
      if (error || !data.session) {
        return setView({ at: error && isNetwork(error) ? "offline" : "expired" });
      }
      await receive(data.session);
    } catch {
      setView({ at: "offline" });
    }
  };

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const access_token = hash.get("access_token");
    const refresh_token = hash.get("refresh_token");
    tokenHash.current = params.get("token_hash");
    // Out of the address bar first: before anything else can read or share it.
    // This also keeps the shared client from parsing the hash itself.
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}?next=${encodeURIComponent(next)}`,
    );
    if (access_token && refresh_token) {
      void receive({ access_token, refresh_token }).catch(() => setView({ at: "offline" }));
    } else if (tokenHash.current) {
      setView({ at: "tap" });
    } else {
      // A reload of this page, or a second tap on a used link in the browser
      // that is already signed in: nothing is wrong, carry on.
      (async () => {
        const { data } = await supabaseBrowser().auth.getUser();
        if (data.user) window.location.replace(next);
        else setView({ at: "expired" });
      })().catch(() => setView({ at: "expired" }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  const newMail = (
    <a href={retryPath(next)} className="mt-3 block w-full py-2.5 text-center text-sm font-bold text-gray-700">
      메일 다시 받기
    </a>
  );

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-6 py-16">
      <ClayRow items={COMPACT} />
      {view.at === "working" && (
        <h1 role="status" className="text-2xl font-extrabold leading-snug tracking-tight">
          {t("로그인하고 있어요…", "로그인하고 있습니다…")}
        </h1>
      )}
      {view.at === "tap" && (
        <>
          <Title>{t("거의 다 왔어요!", "거의 다 왔습니다")}</Title>
          <Text>{t("아래 버튼을 누르시면 바로 이어져요.", "아래 버튼을 누르시면 바로 이어집니다.")}</Text>
          <Button onClick={redeem}>계속하기</Button>
        </>
      )}
      {view.at === "ask" && (
        <>
          <Title>{t("이 계정으로 계속할까요?", "이 계정으로 계속하시겠습니까?")}</Title>
          <Text>
            <strong className="break-all text-gray-800">{view.email}</strong>
            <br />
            {t(
              "내 이메일 주소가 아니라면 이 화면을 닫아 주세요.",
              "본인의 이메일 주소가 아니라면 이 화면을 닫아 주세요.",
            )}
          </Text>
          <Button onClick={accept}>이 계정으로 계속하기</Button>
        </>
      )}
      {view.at === "offline" && (
        <>
          <Title>{t("연결이 잠시 끊겼어요", "연결이 잠시 끊겼습니다")}</Title>
          <Text>
            {t(
              "인터넷 연결을 확인하고 다시 눌러 주세요. 받으신 링크는 그대로 쓸 수 있어요.",
              "인터넷 연결을 확인하고 다시 눌러 주세요. 받으신 링크는 그대로 쓰실 수 있습니다.",
            )}
          </Text>
          <Button onClick={() => void (tokens.current ? accept() : redeem())}>다시 시도하기</Button>
          {newMail}
        </>
      )}
      {view.at === "expired" && (
        <>
          <Title>{t("링크가 만료됐어요", "링크가 만료되었습니다")}</Title>
          <Text>
            {t(
              "메일의 링크는 한 번만, 정해진 시간 안에 쓸 수 있어요. 새 메일을 받아 주세요.",
              "메일의 링크는 한 번만, 정해진 시간 안에 쓰실 수 있습니다. 새 메일을 받아 주세요.",
            )}
          </Text>
          <a
            href={retryPath(next)}
            className="nb-btn nb-btn-primary block w-full py-3.5 text-center text-[15px]"
          >
            메일 다시 받기
          </a>
        </>
      )}
    </main>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return <h1 className="mb-4 text-2xl font-extrabold leading-snug tracking-tight">{children}</h1>;
}
function Text({ children }: { children: React.ReactNode }) {
  return <p className="mb-8 text-[15px] leading-relaxed text-gray-600">{children}</p>;
}
function Button({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="nb-btn nb-btn-primary w-full py-3.5 text-[15px]">
      {children}
    </button>
  );
}

export default function ConfirmPage() {
  return (
    <Suspense>
      <ConfirmFlow />
    </Suspense>
  );
}
