"use client";

// Landing page of the link in a sign-in email (src/lib/supabase/email.ts).
// Supabase puts the new session, or an error, in the part after "#", which
// never reaches the server; that is why this is a page and not a route.
//
//   #access_token=…&refresh_token=…  → store the session, go on to ?next=
//   #error_code=otp_expired…         → say so, offer a new email

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { COMPACT, ClayRow } from "@/components/ClayRow";
import { safeNextPath } from "@/lib/auth/next";
import { supabaseBrowser } from "@/lib/supabase/client";

const DEFAULT_NEXT = "/register?step=details";

/** Where to ask for a new email: the same page, without skipping its steps. */
function retryPath(next: string): string {
  const url = new URL(next, "https://app.invalid");
  if (url.pathname !== "/register") return `/login?next=${encodeURIComponent(next)}`;
  url.searchParams.delete("step");
  return url.pathname + url.search;
}

function ConfirmFlow() {
  const params = useSearchParams();
  const next = safeNextPath(params.get("next")) ?? DEFAULT_NEXT;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const access_token = hash.get("access_token");
    const refresh_token = hash.get("refresh_token");
    // Out of the address bar first: before anything else can read or share it.
    // This also keeps the shared client from parsing the hash itself.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    (async () => {
      const supabase = supabaseBrowser();
      if (access_token && refresh_token) {
        const { error } = await supabase.auth.setSession({ access_token, refresh_token });
        if (!error) {
          // A full load, so the header and the layouts see the new session.
          window.location.replace(next);
          return;
        }
      } else {
        // A reload of this page, or a second tap on a used link in the browser
        // that is already signed in: nothing is wrong, carry on.
        const { data } = await supabase.auth.getUser();
        if (data.user) {
          window.location.replace(next);
          return;
        }
      }
      setFailed(true);
    })().catch(() => setFailed(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-6 py-16">
      <ClayRow items={COMPACT} />
      {failed ? (
        <>
          <h1 className="mb-4 text-2xl font-extrabold leading-snug tracking-tight">
            링크가 만료됐어요
          </h1>
          <p className="mb-8 text-[15px] leading-relaxed text-gray-600">
            메일의 링크는 한 번만, 정해진 시간 안에 쓸 수 있어요. 새 메일을 받아 주세요.
          </p>
          <a
            href={retryPath(next)}
            className="nb-btn nb-btn-primary block w-full py-3.5 text-center text-[15px]"
          >
            메일 다시 받기
          </a>
        </>
      ) : (
        <h1 role="status" className="text-2xl font-extrabold leading-snug tracking-tight">
          로그인하고 있어요…
        </h1>
      )}
    </main>
  );
}

export default function ConfirmPage() {
  return (
    <Suspense>
      <ConfirmFlow />
    </Suspense>
  );
}
