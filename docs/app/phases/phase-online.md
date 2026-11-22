# Phase O: the online course inside the app (game-style, personalized)

Status: PLAN, 2026-10-20, no code. Written after the first curriculum pass
(private workspace repo, `curriculum/online/`: `00-game-design.md`,
`01-spine-world-0.md`, `02-spine-world-2.md`, `tracks/*.md` and the per-level
full-depth files). Follows `process.md` (contracts first, builders on
non-overlapping files, fresh-context reviewer, deploy steps, stop for Eric).

## 0. What this is and is not

A new surface for self-paced learners: worlds, levels, missions, XP, weekly
streaks, quests, boss fights, collections, opt-in leaderboards, buddies,
referrals. It reuses the account, the survey, the profile, the artifact
tables and the staff pages. It is not the Week 1 to 3 cohort labs (those stay
as they are for offline cohorts); where an online mission produces the same
artifact (Work Map, harness, blueprint, baseline), it writes to the same
tables through the same routes, so a learner can switch formats and staff see
one record.

Mission text is product content and lives in the private workspace repo. The
public innovlabs repo never contains mission text: content is seeded into the
database from the private repo by a local script (same pattern as
`scripts/seed-harness-templates.ts`).

## 1. Contracts (written first, in one commit)

### 1.1 Content model (`src/lib/course/types.ts`)

```
Course { code: TrackId | 'spine0' | 'spine2'; version; levels: Level[] }
Level { id: 'L1'..'L12'; title; goal; bossMissionId; missions: Mission[]; skipTest?: SkipTest }
Mission { id: 'M4.2' | 'B4' | 'M4.A'; title; minutes; xp: XpSplit; boxed?: 'full_agent';
          personalization: SlotId[]; artifact?: ArtifactRef; requires?: Requirement[];
          beats: Beat[] }
Beat { kind: '상황'|'알기'|'해보기'|'내 업무에'|'확인'|'보상'; screens: Screen[] }
Screen { text: SlotText; media?: MediaRef; interaction?: Interaction }
Interaction = I1 Sort | I2 Pick | I3 Spot | I4 Slots | I5 Order | I6 Predict | I7 Choose
            | I8 Timer | I9 MyTask | I10 Checklist | I11 AssistantLab | I12 Duel
SlotText = string with {{s1.task}}, {{s2.example}} … resolved server-side from user_profile
```

Content is JSON per mission, compiled from the markdown by a converter script
(`scripts/course/compile.ts`, reads the private repo path from an env var,
validates against the types, writes `course_content` rows). The markdown stays
the source of truth; the JSON is a build output.

### 1.2 Tables (migration 0012, all with RLS and the revoke pattern of 0010)

- `course_content` (mission_id, course_code, version, json, published_at):
  readable by authenticated; written by service role only.
- `course_progress` (user_id, mission_id, state: locked|open|done, beat_reached,
  score, updated_at): learner reads own; writes only via routes.
- `xp_ledger` (user_id, mission_id, beat, amount, reason, created_at):
  append-only, sum is the learner's XP; no update or delete path.
- `streak` (user_id, week_start, kept bool, shield_used bool): one row per
  ISO week, written by a nightly job and by mission completion.
- `badge_award` (user_id, badge_id, artifact_ref, created_at): append-only;
  every badge row points at an artifact or a logged behavior.
- `quest` (user_id, week_start, quest_id, done_at): three per week, generated
  from state by a pure function (`src/lib/course/quests.ts`).
- `nickname` (user_id, nickname, leaderboard_optin bool): off by default.
- `buddy_pair` (a, b, created_at, ended_at): visible fields are streak, level,
  mission count; never artifacts (enforced by a view).
- `referral` (code, referrer_id, referred_id, qualified_at): `qualified_at` set
  only when the referred learner's Work Map exists (B1 done); rewards are
  ledger rows written then.
- `drill_result` (user_id, drill_id, date, score): the daily 오늘의 한 판.

Leaderboard reads go through SQL views that expose nickname + XP only,
weekly windows, and the org board only when `count(*) >= 5` for that org
(reusing the org report rule).

### 1.3 Routes

`/app/course` (world map) · `/app/course/[level]` (level page, boss state) ·
`/app/course/m/[missionId]` (the mission player, one beat per screen) ·
`/app/course/board` (leaderboards) · `/app/course/buddy` · `/app/course/invite`.
APIs under `/api/course/*`: `progress` (advance a beat, idempotent), `xp`
(server-computed only; the client never posts an amount), `artifact` (delegates
to the existing `/api/artifacts/*` routes), `feedback` (I11 rubric call to the
Claude API with a cached system prefix per rubric; same constraints as the
one-pager slots), `quests`, `referral`, `buddy`.

### 1.4 Personalization

Slots S1 to S8 resolve from `user_profile` plus course state in one server
function (`src/lib/course/slots.ts`); the mission player receives resolved
text. S2 example variants are chosen by rule from Q1/Q3; S5 path from the depth
flag; nothing generated. The I11 feedback rubric is the only LLM call.

## 2. Build order (sub-phases, each reviewed and deployed on its own)

| Sub-phase | Ships | Why first |
|---|---|---|
| O1 Engine + Level 1 | the 12 interaction components, the mission player, `course_content`, `course_progress`, `xp_ledger`, World 0 Level 1 (6 missions) seeded, the world map | Everything else is content on top of this; Level 1 is the pilot and the funnel |
| O2 World 0 + game loop | Levels 2 and 3, streaks, quests, badges, the 하네스 덱 and 도구 카드 collections, the daily drill, skip-ahead tests | Completes the shared part every track needs |
| O3 First track | DOC Levels 4 to 10 seeded, the 검증 던전 room component, Level 11 and 12 (World 2), the evidence package screen | A learner can graduate end to end |
| O4 Social | nicknames, opt-in leaderboards (five boards), buddies, referrals with artifact-gated rewards, 우리 팀 초대 | Needs real learners to be worth anything |
| O5 Remaining tracks + media | RES, DAT, SAL, CON, MGT, SMB seeded; media assets attached as they are produced; agent-path boxed missions | Content, not code |

Rough size: O1 is the big one (the 12 components and the player are the
product). O2 to O4 are each about the size of Phase 2b. O5 is seeding.

## 3. Rules check (CLAUDE.md)

Survey responses untouched (reads only). Registration gate unchanged (the
course sits behind login; World 0 Level 1 as a free funnel is Eric's call).
LLM only in the I11 feedback rubric, template with constrained slots, no
curriculum facts. Outcome language: the Level 11 evidence line shows two
measurements with dates, no percentage. Privacy: artifacts learner-only;
boards and buddies see nickname, XP, streak, counts; org aggregates min 5.
Korean 해요체 from the curriculum files; strings listed for Eric's review per
sub-phase as before. Append-only ledgers; no update path on XP, badges,
referrals.

## 4. Decisions needed before O1 (Eric)

1. World 0 Level 1 free (funnel) or behind enrollment.
2. The coach: character or voice; name. [코치] in all content until then.
3. The word for XP and the level titles (design §3.1 placeholders).
4. Referral rewards: content only (as designed) or also money/discount.
5. Whether the online course is sold per track, per block, or as one.

## 5. Open technical questions (mine, decide at O1 contracts)

- Mission JSON size and caching: one row per mission, edge-cached per
  version, resolved slots applied at request time.
- I8 timers: server timestamps, client display only, so a reload cannot fake
  a duration.
- I11 paste size cap and PII scrub before the rubric call (reuse the masking
  helper the DAT track's R5 rule needs).
- Offline cohort learners who also do the online course: progress is per
  mission, artifacts are shared, so the labs page shows "done in the course".
- Baseline contract change: the online B3 adds an optional 재료 크기 (number +
  unit: 건/명/행/쪽/개) to the locked baseline, and Level 11 reads it back. The
  live `lock_baseline()` payload (migration 0011) gets the same optional field in
  0012, so offline and online baselines stay one shape.

## 6. Change log

- 2026-10-20: first plan, after the first curriculum pass.
- 2026-10-21: O1 follow-up (four Level 1 gaps), below.
- 2026-11-22: review fix pass after the phone playthrough, at the end.

## O1 build plan (2026-10-20, Eric chose "start the course build")

Scope: the engine and World 0 Level 1 (M1.1–M1.5, B1, skip test S1) live
behind login at `/app/course`. Out of O1: streaks, quests UI, leaderboards,
buddies, referrals, LLM feedback on I11 (static example only), Levels 2+,
media assets (placeholder cards). Branch `online-o1` in worktree
`.claude/worktrees/online-o1`.

Decisions (mine, marked; Eric may overturn):
- O1-D1 Access: any signed-in learner with a profile sees Level 1. Gating by
  enrollment or payment waits on Eric's pricing pick (§4).
- O1-D2 Look: the app's live clay + glass tokens. All course styling lives in
  `src/components/course/course.css` plus tokens, so the style-board pick
  re-skins without touching logic.
- O1-D3 Content: one JSON per mission in the private repo
  (`claude-workspace/curriculum/online/content/spine0/L1/*.json`), seeded into
  `course_content` by `scripts/course/seed-content.ts` with the service role.
  The public repo holds the engine and types only.
- O1-D4 XP: server-computed in `/api/course/answer` and `/api/course/step`
  from the stored content; the client never sends an amount. Answers are in
  the content the browser receives (needed for instant feedback); the server
  re-checks before paying. Idempotent per item key (unique index).
- O1-D5 Artifacts: the own-work beats write through the existing lab drafts
  and routes. M1.1 seed rows and M1.3–M1.5 use the `work_map` draft and the
  existing StepWrite / StepClassify / StepCandidates editors; M1.5 ends with
  POST /api/artifacts/work-map. B1 ends with POST /api/artifacts/drill. The B1
  quest opens /app/lab/time-log (method before). Staff see one record either
  way. Assistant outputs pasted in B1 stay in the browser (drill route rule).
  Superseded 2026-10-21 (Eric approved): see "O1 follow-up" below.
- O1-D6 Personalization: `{{slots}}` resolved on the server
  (`src/lib/course/slots.ts`) from user_profile.core and the work map; static
  variants only, no generation.

File ownership (process.md §3):

| Agent | Owns | Must not touch |
|---|---|---|
| server | `src/lib/course/{validate,state,score,slots,content}.ts`, `src/app/api/course/**`, `scripts/course/seed-content.ts`, `scripts/checks/course-o1.mjs` | components, pages, types.ts, the migration |
| ui | `src/components/course/**`, `src/app/app/course/**`, one link on `src/app/app/courses/page.tsx` | lib/course (imports only), api, lab components (import only) |
| content | private repo `curriculum/online/content/spine0/L1/*.json` | anything in the public repo |

Contracts (main session, committed first): migration 0012, `src/lib/course/types.ts`.

Definition of done: lint + build clean; content validates; signed-in check
script passes on the dev server (answer idempotency, caps, RLS: learner reads
own rows only, cannot insert; anon nothing); a 375 px browser pass through all
six missions; the work map submitted from M1.5 shows on /app/lab/work-map and
the staff learner page; fresh-context review; deploy (0012 → seed → droplet
pull + build) and live checks with tagged test accounts, cleaned up after.

## O1 look and motion (2026-10-20, Eric picked "Mix C")

Board: https://claude.ai/artifact/MMtS1cdMAYKyzLjveEwiFz (source in session 51f31f84's scratchpad, `course-looks/index.html`).

- **Look = Mix C**: the app's clay + glass as it is (wash, frosted cards, Jua + body face), plus Look 2's saturated colours on everything tappable: action `#2f5bff`, done `#3ddc97`, chips `#ffe27a`, boss `#ff4f8b`, accent text `#2f5bff`. Tappable things are chunky clay buttons: `inset 0 -5px 0 rgba(0,0,0,.22)` bottom lip, press = translateY(3px) with a 2px lip. Level dots get the same lip. Progress fill is a blue-to-pink gradient. All of it through the `--course-*` vars in course.css (O1-D2), so nothing else in the app changes.
- **Coach 모아** (rulebook §3.11): shipped as pre-rendered sprite sheets, 36 frames per state at 256 px (idle 3.6s, think 2.4s, wince 1.6s, nod 1.4s, cheer 1.8s), played with CSS `steps(36, jump-none)`; one-shot moods (wince, nod) play once then settle back. Each mood is acted, face and body together: idle looks left and right, double-blinks, breathes; think looks up, squints, one brow up, mouth shifts, thought dots fill in; wince recoils, squeezes eyes, wavy mouth, sweat drop, then worried eyes; nod nods twice with happy eyes and blush; cheer squats, jumps with a spin, star eyes and sparkles, squash on landing. The antenna lags the body (follow-through). Face glass must not use transmission (it hides the face texture); use a low-opacity clearcoat layer. Source of truth for the acting: the board's `act()` and `drawFace()`. No three.js on phones. Render the sheets once with the board's scene (three 0.160, same materials) in headless Chrome (`--use-angle=swiftshader`), export WebP at 2x, put them in `public/course/moa/`. Component `MoaSprite` (state prop); states: wrong answer = wince, right = nod, thinking steps = think, reward = cheer, else idle.
- **Motion** (all off under `prefers-reduced-motion`, everything readable at rest):
  map nodes pop in staggered (60 ms), current dot pulses, boss dot wobbles every 3 s, coach bubble pops in;
  card sort: right = card flies out to its side and the next card rises in, wrong = shake and the card stays, combo label bumps;
  reward: XP counts up over 0.9 s, breakdown chips pop in one by one, level bar fills, 16 clay bits burst, 모아 cheers;
  layer drop: when a correction is folded into a harness, a new clay layer drops under 모아 (rulebook §3.11).

## O1 follow-up: four Level 1 gaps (2026-10-21, Eric approved)

- **After Level 1.** The level end card (B1's reward, and the level map once
  B1 is done) says what Level 2 leaves the learner with (its goal line in
  `01-spine-world-0.md`), offers one tap "레벨 2가 열리면 알려 주세요", and lists
  the Monday action: candidate #1 the usual way with the time log, then the
  2라운드 카드 (copyable). The tap writes `course_interest` (migration 0013)
  through POST /api/course/interest: one row per learner, course and level,
  only after every mission of the level before it is done, no XP. Learners read
  their own row; staff read all (they send the notice).
- **Which assistant the company allows.** New content block `tool` (a dated
  tool card, `ToolCard` in types.ts): course word, rule line, what to do first,
  what never goes in, dated picks, and the read date shown on the card. Product
  names are allowed only in a card's picks (validateMission). B1 S1b carries
  "회사 어시스턴트" (for everyone) and "계정 점검" (personal branch), facts from
  practical-results-map §0.3 [W1]–[W4] and tools-2026-10 T2. No XP.
- **Pasted work survives the tab.** `course_local` (migration 0013): per
  learner and mission, the I11 rounds (20,000 characters each), the picks of
  I7s without an answer, and the order slip. Nothing else. Readable by its
  owner only (no staff policy); written by POST /api/course/local with the
  service role after requireLearner(), every key checked against the mission
  (`src/lib/course/local.ts`). The player starts from the row and saves on every
  change; sessionStorage stays as this tab's copy until the save lands. Deleted
  with the account (cascade). The drill route still stores no outputs.
- **B1 비교 at 375 px.** One round at a time under a sticky toggle (switching
  keeps the scroll position), taller round box, pasted pipe tables shown as
  tables in a sideways-scrolling box, and while writing the chip lines either
  round opens in a bottom sheet.

Open for Eric: the registration consent's 수집 항목 does not name course work
(Work Map, drill sheet and now the pasted rounds); the Level 2 notice channel
(the copy says "알려 드릴게요" without naming email); and B1 asks for candidate #1
"the usual way" next time while the 2라운드 카드 says "다음 주에 이 카드로" (the end
card orders them: usual way first, card after).

## Review fix pass 2026-11-22

After a live phone playthrough (375x812; screenshots in
`docs/lessons/review-2026-11-22/shots/`) and the content builder's Level 1
rewrite of the same day. Lint and build clean; `seed-content.ts --check` passes
on the new JSON. Played end to end at 375 px on a dev server against the new
content files (M1.1 to B1, the no-assistant path, a learner resuming mid-M1.1)
with a tagged test account, removed afterwards. Nothing seeded, migrated or
deployed.

Files outside the UI builder's lane, touched because a fix needed it:
`src/components/app/TabBar.tsx` (returns nothing on `/app/course/m/*` and
`/app/course/skip`), `src/app/api/course/step/route.ts` (row minimum),
`src/lib/course/{types,validate,export}.ts` (two optional content keys, card
wording), `src/components/lab/work-map/{StepWrite,StepCandidates}.tsx`
(optional props; the cohort lab renders exactly as before, checked on
`/app/lab/work-map`).

### What changed, by review number

1. **Primary button always in reach.** Inside a mission and the skip test the
   app's tab bar is hidden and the player has an action bar fixed to the bottom
   (safe-area padding; hidden while the keyboard is open over a text field, read
   from `visualViewport`, so it never covers what is typed). It holds 다음, the
   save step of an own-work screen, and on the reward "다음 미션: …" (else 레벨
   지도로). While a step is open the button looks disabled; a tap scrolls to that
   step. The way back is the header link, now "← 지도".
2. **No dead end on a branch.** The block was `hold: true` on B1 "아직 없어요":
   a held option showed its feedback and never called done, and the only other
   option was untrue for that learner. Now a held option shows "지금은 이대로
   계속할게요" under its feedback; the tap stores the value as the choice (blocks
   and options with `if` on it show) and frees 다음, and the item stays open for
   another pick. Content shapes that give a forward path: (a) a plain option
   without `hold` (the new B1 content does this), (b) `hold: true` (engine adds
   the button), (c) any sibling option. An interaction inside an `if` block is
   only pending while it is shown.
3. **Scoring feedback inline** (I4): inside the row card, above the open
   criterion; no floating toast.
4. **Checklist** (I10): the out-of-order line shows under the tapped card;
   ticked items move up in order; pack documents the checklist already shows
   under 재료 보기 are not printed again below (with own material they stay as
   the example); one button copies all pieces with their lines. Numbers show
   only on an ordered list.
5. **Work map screens**: the sticky panel is gone; its count is one line in the
   action bar ("9줄 · 목표 8~25줄", "3줄 남았어요") and the details sit in the
   flow under the editor. Rows get hour chips (30분, 1, 2, 4, 8시간) beside the
   stepper. Course minimum is 8 rows with hours: client `MIN_MAP_ROWS` in
   `I9MyTask.tsx`, server `MIN_ROWS` in `api/course/step/route.ts`
   (`work_map_rows` 12 → 8, `work_map_extra_row` 13 → 9), message in
   `context.tsx`. The cohort lab keeps its own rule.
6. **Find the invented line**: when the pasted Round 2 equals the I11's
   `exampleText` and the I11 carries the new optional `exampleTarget` (a
   substring of it), the mark is checked against it like M1.2's I3. **Content
   needed:** B1 `s3.round2` has no `exampleTarget` yet, so today any mark still
   passes; add `"exampleTarget": "전환율이 12% 상승했습니다."`.
7. **Tables**: pipe tables render as tables in tappable documents (a table row
   is one tappable unit, the same segment as before, so answers are unchanged),
   doc blocks, 재료 보기, reveal blocks and the skip test. Document boxes grow
   with their text (no 280 px inner scroll); the B1 compare viewer keeps its own
   box by design.
8. **Duplicates**: a content line equal to an interaction's own instruction is
   dropped (seam hint, "(N개 선택)"); the card step says "비워 두면 카드에는
   '–'로 남아요."; inside the course the lab editors hide their own intro and
   say 설문.
9. **Drafts and one tap**: typed text not saved yet is kept in sessionStorage
   (`c-draft:<mission>:<interaction>`, try/catch) for seed rows, the extra row,
   the card, both drill lines, pasted rounds and the compare lines, and cleared
   on save. Own-work steps hand their save to the action bar: "조각 저장하고
   다음", "저장하고 다음" when several are ready.
10. **Skip test card** says it disappears once a mission starts.
11. **One number**: the reward's big number is the mission total out of its
    maximum ("110 / 130 XP"); sort and scoring show the part's XP as paid by the
    server, no separate 점수; badges, the tool card and the map's badge section
    carry a one-line meaning.
12. **Candidate picker**: heading counts the rows and the picks separately;
    picked rows lead the list in order; a warning (never a block) when a lower
    candidate scores higher than 1번. B1 compare toggle is labelled 보기.
    **M1.4 bar label not fixed in code:** the marker is the M1.1 guess kept in
    the browser and the label is content. `PJBar` now also accepts an I7 id of
    the same mission as `guess.key`; to show M1.4's own guess use
    `{"key":"s1.guess","label":"아까 내 짐작","share":{"q1":0.75,"q2":0.5,"q3":0.25}}`.
13. **Level end card** leads with this week's action, then the Level 2 notice.
14. **Media not produced yet**: on a screen with a text version, the alt text
    shows as a short card ("한눈에 보기") and the text version folds under its
    label. Screens without a text version still show nothing (there the alt
    would give away the answer).

### Coordinator follow-up, same day

- Row minimum 8 in all three places (above).
- "Old way" wording removed: level end card and reward link (time log opens
  with `method=harness` / the quest's own method), the quest header is the plain
  "퀘스트", the calendar event uses the quest's label. `DrillForm.tsx` and the
  time log's `methodNote` are unchanged and still read right for the cohort.
  **Open:** `/app/lab/time-log` ignores `method` and shows the cohort's "늘 하던
  방식 그대로" header to a course learner too; the content tells them to pick
  하네스. Needs a course variant of that page (lab lane).
- The quest never gates: the screen moves on without 퀘스트 받기.
- Order is not graded: the fixed "순서를 보세요…" line is gone from the compare
  feedback and the card says "넣을 네 조각 … (순서는 상관없어요)".
- Copy-all shows for unordered checklists ("네 조각 한 번에 복사").
- I2 takes an optional `rightLine` (types + validate); without it "맞아요.".
- The `memo` option tags the sheet "가린 내 자료" (was "내 메모").
- New content verified: M1.1 t1/t2 (I11 with example at 0 XP, I7 without an
  answer), part "첫 시도", B1 `later` without hold, `none` account through to the
  reward, reveal blocks. A learner past M1.1 shows 110 / 130; one mid-M1.1
  resumes on t1; neither locks.
- Long sample documents in I2 and the skip test fold to their first lines with
  더 보기 (open after the pick).
- Wording: "내 업무 조각 N개를 워크맵에 저장했어요", "업무 종류" in the export
  and labels. **Kept:** the on-screen 씨앗 tag and the 영역 buttons, because the
  new M1.3 text points at them by name ("화면에 '씨앗'이라고 표시된 줄",
  "화면에는 '영역'이라고 나와요"); renaming needs a content change with it.

### Not done

- Keyboard behaviour is not verified on a real phone (headless Chrome has no
  on-screen keyboard).
- The skip test was not replayed (the test account had started missions); it
  builds and shares the bar's styles.

### New or changed Korean strings (for the owner's review)

Action bar and navigation
- `← 지도`
- `저장하는 중…` · `저장` · `저장하고 다음` · `저장하고 보상 받기`
- `<이름>하고 다음` with: `조각 저장`, `워크맵 저장`, `한 줄 저장`, `가르기 저장`,
  `워크맵 제출`, `기록 다시 보내기`, `카드 저장`, `지어낸 것으로 표시`,
  `N라운드 결과 저장`, `비교 저장`
- `이 화면의 활동을 마치면 다음으로 가요.`
- `표시한 다른 점 N개 · 4개부터 저장`
- `N줄 · 목표 8~25줄` (was 12~25줄)

Interactions
- `지금은 이대로 계속할게요` · `이대로 계속해요. 준비되면 위에서 다시 골라도 돼요.`
- `순서대로 한 번에 복사` · `네 조각 한 번에 복사`
- `<파트> XP n / m` (replaces `n점` and `해보기 점수 n점 → XP는 최대 m까지 쌓여요.`)
- `맞아요.` (scoring; was `맞아요. +10`)
- `거기는 지어낸 곳이 아니에요. 재료에 없는 숫자가 들어간 문장을 다시 찾아보세요.`
- `✓ 맞아요. 재료에 없는 문장이에요.`
- `비워 두면 카드에는 '–'로 남아요.` (was `모르면 비워 둬도 돼요. 카드에는 '–'로 남아요.`)
- `점수가 더 높은 줄이 아래에 있어요: 후보 N '…' n점. '↑ 위로'를 눌러 1번으로 올려 보세요. 이유가 있다면 그대로 둬도 제출할 수 있어요.`
- `처리 줄 N개 · 후보 N개 중 N개 고름`
- `보기` (compare toggle) · `더 보기` · `접기` · `한눈에 보기`
- `30분` `1시간` `2시간` `4시간` `8시간` (hour chips) · `설문에서 답한 시간`
- `시간까지 적힌 줄이 워크맵에 8줄보다 적게 저장돼 있어요. …` (was 12줄)
- `내 업무 조각 N개를 워크맵에 저장했어요.` (was `워크맵 씨앗 N줄을 저장했어요.`)
- `이미 끝낸 미션이에요. 여기서 저장하면 워크맵에 넣은 조각이 바뀌어요.`
- `… 같은 일이 두 군데에 적혀 있는지 보세요.` (was 두 영역에)
- `가린 내 자료 · …` (sheet tag; was `내 메모 · …`)
- `퀘스트` (was `퀘스트 · 평소 방식/하네스`) · calendar: `퀘스트: <라벨>`,
  `기록을 남길 때는 시작, 끝, 끊긴 횟수를 시간 기록에 적어요.`
- Compare feedback: `고칠 점: 재료에 없는 숫자나 계획이 있으면 지우거나 [확인 필요]로 바꾸세요.` (the order line removed)
- 2라운드 카드: `넣을 네 조각: 잘된 예시 · 양식 · 이번 주 재료 · 지시 한 줄 (순서는 상관없어요)` (was `넣는 순서: 1 잘된 예시 → …`)
- Work map export header: `업무 종류` (was `영역`)

Reward, map, cards
- `레벨 전체 n / m XP` · big number `n / m XP`
- `도구 카드예요. 이 미션에서 쓴 도구와 지킬 규칙을 적어 둔 카드로, 레벨 지도에 모여요.`
- `배지예요. 이 미션에서 결과물을 남겼다는 표시로, 레벨 지도에 모여요.`
- `도구 카드는 이 코스에서 쓰는 도구와 지킬 규칙을, 확인한 날짜와 함께 적어 둔 카드예요.`
- `배지는 미션에서 결과물을 남겼다는 표시예요. 도구 카드는 코스에서 쓰는 도구와 지킬 규칙을 날짜와 함께 적어 둔 카드예요.`
- `약 3분 · 한 번만 볼 수 있어요 · 미션을 시작하면 사라져요`
- Level end: `레벨 N 완료. 이번 주에 바로 써 볼 수 있어요` · `이번 주에 할 일` ·
  `지금 가진 것만으로 할 수 있어요.` ·
  `이번 주에 '…'를 할 때 2라운드 카드를 꺼내세요. 예시, 양식, 재료, 지시 네 조각을 넣고, 지어낸 것을 확인하고, 남는 일을 직접 하면 돼요.`
  (without a card: `… 네 조각을 다 넣어 보세요. …`) ·
  `시간 기록은 선택이에요. 남길 때는 방식을 '하네스'로 고르세요. '전' 숫자는 워크맵에 적어 둔 시간이에요.`
- Lab editor inside the course only: `다른 사람이 관리하는 일은 점수가 높아도 3번으로 내리고, 1번과 2번은 처음부터 끝까지 내가 맡은 일로 두세요.` (existing sentence, now shown alone)

### Code review fixes 2026-11-22

A review of `82635b1..HEAD` said "fix first". Each finding was checked against
the code first.

- **B1 invention, example round (must fix):** after two wrong marks on the
  built-in example the invented line is highlighted and put in the field, so
  the learner can always go on. The "다 봤는데 지어낸 게 없어요" reveal right
  after the step is hidden when the answer is known (MissionPlayer drops it).
  The step still pays 40 XP on the example round (product call, kept).
- **Stale `course_local` keys (must fix):** `checkLocalPatch` now drops a key
  the mission no longer has (a slip without an ordered I10, an unknown choice
  id or option, a round with no I11) and lists it in `dropped`; only a
  malformed value (wrong type, over the cap) is a 422. A body of only stale
  keys stores nothing and answers 200. The player no longer sends a slip when
  the mission has no ordered checklist. Self test and `course-o1.mjs` updated.
- **Hold choices:** the server now stores a `hold` option as a branch pick.
  The player already keeps it on purpose ("지금은 이대로 계속할게요" restores
  after a reload through `keptHold`), so the server was the side that was wrong.
- **Double tap on the action bar:** a ref lock covers the whole tap and stays
  on for 400 ms after a screen change, so the second tap of a double tap never
  moves past the new screen.
- **`/app/lab/time-log?method=`:** the plain page's form opens on that method
  (with a note when it is not 기존 방식); `from=week3` and `from=baseline` keep
  their own.
- **Bottom padding:** `.c-root` with an action bar gets 3rem more bottom
  padding, so a status line over the button never hides the screen's last line.
- **Step route comment:** `work_map_extra_row` is 9 rows (was documented as 13).
- **Skipped, not real:** the work map's 10-row warning. It is the cohort lab's
  rule; the course's rules (`candidates: "flex"`) return before it, so a course
  learner never sees it (the self test asserts that).
- Two self-test checks that lagged this branch were updated (the unordered
  card wording and the dotted bar key). The self test passes 189/189.

New Korean strings (for the owner's review)
- `여기예요. 표시한 문장의 숫자는 재료에 없어요.` /
  `아래 칸에 넣어 뒀어요. ‘지어낸 것으로 표시’를 누르면 다음으로 넘어가요.`
- Time log, opened with `?method=harness|pipeline`:
  `미션에서 연 기록이라 ‘<방식>’ 방식으로 열어 뒀어요. 다르게 했다면 바꿔 주세요.`
