// New visitor, end to end in a real browser: diagnosis → registration by email
// → report → app. Covers what broke for real people on 2026-12-29: the emailed
// link was dropped, the code did not fit the box, the diagnosis started over.
//
//   PLAYWRIGHT_CORE=<path to playwright-core> CHECK_BASE=http://localhost:3000 \
//     node scripts/checks/signup-flow.mjs [out-dir]
//
// No email is sent: the browser's request is intercepted, and the link and
// code come from the admin API for throwaway @innovlabs.test accounts, which
// are deleted at the end together with the survey rows this run created.
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? "playwright-core");
const BASE = process.env.CHECK_BASE ?? "http://localhost:3000";
const LIVE = "https://app.innovlab.me"; // accepted as a return address by Supabase
const OUT = process.argv[2] ?? null;
if (OUT) mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8").split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2]]),
);
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const run = Date.now().toString(36);
const emails = [], responses = new Set();
let failed = 0;
const check = (name, pass, detail = "") => {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${pass ? "" : `  -> ${detail}`}`);
};

async function browser(name) {
  const ctx = await chromium.launchPersistentContext(join(homedir(), ".cache/claude-chrome/signup-check", name), {
    channel: "chrome", headless: true, viewport: { width: 390, height: 844 }, locale: "ko-KR",
  });
  await ctx.clearCookies();
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  page.setDefaultTimeout(15000);
  await page.goto(`${BASE}/login`);
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  return { ctx, page };
}
const h1 = (page) => page.locator("h1").first().innerText();
const sees = (page, text) => page.getByRole("heading", { level: 1, name: text }).waitFor().then(() => true, () => false);
const shot = (page, name) => (OUT ? page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true }) : null);

/** The whole employee diagnosis, by tapping. */
async function diagnosis(page) {
  await page.goto(`${BASE}/start`);
  await page.getByRole("button", { name: /회사에서 일하고 있어요/ }).click();
  await page.waitForURL("**/survey*");
  for (let i = 0; i < 30 && new URL(page.url()).pathname === "/survey"; i++) {
    await page.locator("h1").first().waitFor();
    const before = await page.locator("body").innerText();
    const radios = page.getByRole("radio");
    const n = await radios.count();
    if (n === 40) for (let k = 0; k < 8; k++) await radios.nth(k * 5 + (k === 0 ? 3 : 1)).click();
    else if (n) await radios.first().click();
    else if (await page.getByRole("checkbox").count()) await page.getByRole("checkbox").first().click();
    else if (await page.locator("[aria-pressed]").count()) await page.locator("[aria-pressed]").first().click();
    else if (await page.locator("textarea, input[type=text]").count())
      await page.locator("textarea, input[type=text]").first().fill("매주 여러 팀 자료를 모아 보고서로 정리하고 표로 옮깁니다.");
    const next = page.locator("button.nb-btn-primary");
    if (await next.count() && (await next.first().isEnabled())) await next.first().click().catch(() => {});
    await page.waitForFunction((b) => document.body.innerText !== b, before, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(300);
  }
  await page.waitForURL("**/teaser");
  const pick = page.getByRole("button", { name: /트랙/ });
  if (!(await page.getByRole("link", { name: /무료 등록/ }).count())) await pick.first().click();
  await page.waitForFunction(() => sessionStorage.getItem("survey_response_id_v1_1"));
  responses.add(await page.evaluate(() => sessionStorage.getItem("survey_response_id_v1_1")));
}

/** Teaser → consent → email address → "check your mailbox". Returns what was asked of Supabase. */
async function requestEmail(page, email, status = 200, body = "{}") {
  let sent = null;
  await page.route("**/auth/v1/otp*", async (route) => {
    if (route.request().method() === "OPTIONS") return route.continue();
    sent = { url: new URL(route.request().url()), body: route.request().postDataJSON() };
    await route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "*", ...(status === 429 ? { "x-sb-error-code": "over_email_send_rate_limit" } : {}) }, body });
  });
  await page.getByRole("link", { name: /무료 등록/ }).click();
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "동의하고 계속하기" }).click();
  await page.getByRole("button", { name: "이메일로 계속하기" }).click();
  await page.getByPlaceholder("이메일 주소").fill(email);
  await page.getByRole("button", { name: "인증 메일 받기" }).click();
  await page.waitForTimeout(600);
  return sent;
}

/** What the real email would have carried. */
async function mail(email, sent) {
  emails.push(email);
  const redirectTo = sent.url.searchParams.get("redirect_to").replace(BASE, LIVE);
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo, data: sent.body.data } });
  if (error) throw error;
  const p = data.properties;
  return {
    code: p.email_otp,
    // Follow Supabase's own redirect, then swap the live address for BASE.
    open: async () => {
      const res = await fetch(p.action_link, { redirect: "manual" });
      return res.headers.get("location").replace(LIVE, BASE);
    },
  };
}
async function finishDetails(page) {
  await page.getByPlaceholder("예: 김민지").fill("테스트 방문자");
  await page.getByRole("button", { name: "등록 마치기" }).click();
  return sees(page, /등록이 끝났어요/);
}
const address = (tag) => `signup-${run}-${tag}@innovlabs.test`;

const scenarios = {
  async code() {
    const { ctx, page } = await browser("a");
    await diagnosis(page);
    const sent = await requestEmail(page, address("code"));
    check("code: mailbox screen", await sees(page, "메일함을 확인해 주세요"), await h1(page));
    await shot(page, "1-mailbox");
    const m = await mail(address("code"), sent);
    await page.getByPlaceholder("인증 코드").fill(m.code);
    await page.getByRole("button", { name: "확인", exact: true }).click();
    check(`code: ${m.code.length}-digit code accepted`, await sees(page, /어떻게 불러드리면/), await h1(page));
    check("code: registration finishes", await finishDetails(page), await h1(page));
    await page.getByRole("button", { name: "맞춤 리포트 보기" }).click();
    const report = await page.getByRole("link", { name: "나의 AI 교육으로 가기" }).waitFor({ timeout: 60000 }).then(() => true, () => false);
    const text = await page.locator("main").innerText();
    check("code: report is written", report && !/다시 시도/.test(text), text.slice(0, 200));
    await shot(page, "2-report");
    await page.getByRole("link", { name: "나의 AI 교육으로 가기" }).click();
    await page.waitForURL("**/app/education");
    await page.waitForLoadState("networkidle");
    await shot(page, "3-app-education");
    for (const tab of ["/app/course", "/app/resources", "/app/community", "/app/profile"]) {
      const r = await page.goto(BASE + tab);
      check(`code: ${tab} opens`, r.status() === 200 && new URL(page.url()).pathname.startsWith("/app/"), page.url());
      await shot(page, `4${tab.replaceAll("/", "-")}`);
    }
    await page.goto(`${BASE}/`);
    check("code: coming back lands in the app", new URL(page.url()).pathname === "/app/education", page.url());
    await ctx.close();
  },
  async otherBrowser() {
    const a = await browser("b");
    await diagnosis(a.page);
    const sent = await requestEmail(a.page, address("other"));
    const b = await browser("b2");
    await b.page.goto(await (await mail(address("other"), sent)).open());
    check("other browser: names the account before signing in", (await sees(b.page, /이 계정으로 계속할까요/)) && (await b.page.locator("main").innerText()).includes(address("other")), await h1(b.page));
    await shot(b.page, "7-ask");
    await b.page.getByRole("button", { name: "이 계정으로 계속하기" }).click();
    check("other browser: link does not restart the diagnosis", await sees(b.page, "개인정보 수집·이용 동의"), `${b.page.url()} ${await h1(b.page)}`);
    check("other browser: no session tokens left in the address", !/access_token/.test(b.page.url()), "token in url");
    await b.page.getByRole("checkbox").first().check();
    await b.page.getByRole("button", { name: "동의하고 계속하기" }).click();
    check("other browser: details", await sees(b.page, /어떻게 불러드리면/), await h1(b.page));
    check("other browser: registration finishes", await finishDetails(b.page), await h1(b.page));
    await a.ctx.close(); await b.ctx.close();
  },
  async sameBrowser() {
    const { ctx, page } = await browser("c");
    await diagnosis(page);
    const sent = await requestEmail(page, address("same"));
    const link = await (await mail(address("same"), sent)).open();
    const tab = await ctx.newPage();
    await tab.goto(link);
    check("same browser: straight to details, no second consent", await sees(tab, /어떻게 불러드리면/), await h1(tab));
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    check("same browser: first tab moves on by itself", await sees(page, /어떻게 불러드리면/), await h1(page));
    await page.waitForTimeout(1500);
    // Leave here, forget everything this browser knows, come back signed in.
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.goto(`${BASE}/app/profile`);
    check("left before the last step: comes back to registration, not the diagnosis", await sees(page, "개인정보 수집·이용 동의"), `${page.url()} ${await h1(page)}`);
    // The bare address, without the reason the app layout adds.
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.goto(`${BASE}/`);
    check("left before the last step: the front door continues too", await sees(page, "개인정보 수집·이용 동의"), `${page.url()} ${await h1(page)}`);
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.goto(`${BASE}/register`);
    check("left before the last step: /register is not blocked", await sees(page, "개인정보 수집·이용 동의"), await h1(page));
    await page.getByRole("button", { name: "처음부터 다시 하기" }).click();
    check("a fresh diagnosis is still possible", await sees(page, /어떤 상황에서 AI를/), `${page.url()} ${await h1(page)}`);
    await ctx.close();
  },
  /** Somebody else's finished diagnosis is still in this browser. */
  async sharedPc() {
    const { ctx, page } = await browser("e");
    await diagnosis(page);
    await page.getByRole("link", { name: /무료 등록/ }).click();
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: "동의하고 계속하기" }).click();
    const other = crypto.randomUUID();
    await page.goto(`${BASE}/register?step=details&rid=${other}&p=hagwon`);
    check("shared PC: consent is asked again for the linked diagnosis", await sees(page, "개인정보 수집·이용 동의"), await h1(page));
    const kept = await page.evaluate(() => [sessionStorage.getItem("survey_response_v1_1"), localStorage.getItem("survey_backup_v1")]);
    check("shared PC: the linked diagnosis wins, the other person's is gone", kept[0] === null && kept[1]?.includes(other), JSON.stringify(kept).slice(0, 200));
    // Unfinished answers survive a closed tab and are offered, not forced.
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.goto(`${BASE}/start`);
    await page.getByRole("button", { name: /회사에서 일하고 있어요/ }).click();
    await page.waitForURL("**/survey*");
    await page.getByRole("radio").first().click();
    await page.waitForTimeout(800);
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(`${BASE}/start`);
    check("closed half-way: offers to continue", await page.getByRole("button", { name: "이어서 하기" }).isVisible().catch(() => false), await page.locator("main").innerText());
    await shot(page, "8-continue");
    await ctx.close();
  },
  async failures() {
    const { ctx, page } = await browser("d");
    await page.goto(`${BASE}/auth/confirm?next=%2Fregister%3Fstep%3Ddetails#error=access_denied&error_code=otp_expired`);
    check("expired link: says so", await sees(page, "링크가 만료됐어요"), await h1(page));
    await shot(page, "5-expired");
    await page.goto(`${BASE}/auth/confirm?next=%2F.%2F%2Fevil.example%2Fx#error=x`);
    check("disguised foreign return address refused", (await page.getByRole("link", { name: "메일 다시 받기" }).getAttribute("href")) === "/register", "href");
    const forged = `x.${Buffer.from(JSON.stringify({ email: "stranger@example.com" })).toString("base64url")}.x`;
    await page.goto("about:blank");
    await page.goto(`${BASE}/auth/confirm?next=%2Fregister#access_token=${forged}&refresh_token=x`);
    check("a stranger's link asks first", await sees(page, /이 계정으로 계속할까요/), await h1(page));
    await page.goto("about:blank");
    await page.goto(`${BASE}/auth/confirm?next=%2F%2Fevil.example#error=x`);
    check("foreign return address refused", (await page.getByRole("link", { name: "메일 다시 받기" }).getAttribute("href")) === "/register", "href");
    await diagnosis(page);
    await requestEmail(page, address("busy"), 429, JSON.stringify({ code: 429, error_code: "over_email_send_rate_limit", msg: "email rate limit exceeded" }));
    check("sending limit reached: offers another way", await page.getByText(/1시간 뒤에 다시/).isVisible(), await page.locator("main").innerText());
    check("sending limit reached: Google is one tap away", await page.getByRole("button", { name: "구글로 계속하기" }).isVisible(), "no button");
    await shot(page, "6-limit");
    await ctx.close();
  },
};
const only = process.env.ONLY?.split(",");
const results = await Promise.allSettled(Object.entries(scenarios).filter(([k]) => !only || only.includes(k)).map(([, f]) => f()));
for (const r of results) if (r.status === "rejected") check("scenario ran to the end", false, String(r.reason).slice(0, 500));

// Clean up only what this run created.
for (let p = 1; p <= 20; p++) {
  const { data } = await admin.auth.admin.listUsers({ page: p, perPage: 200 });
  for (const u of data.users.filter((x) => emails.includes(x.email))) {
    for (const table of ["profile_event", "user_profile"]) await admin.from(table).delete().eq("user_id", u.id);
    await admin.auth.admin.deleteUser(u.id);
  }
  if (data.users.length < 200) break;
}
for (const id of responses) {
  await admin.from("profile_event").delete().eq("survey_response_id", id);
  await admin.from("survey_response").delete().eq("id", id);
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
