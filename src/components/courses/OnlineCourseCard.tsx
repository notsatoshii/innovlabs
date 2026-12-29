// Entry to the self-paced online course (phase-online O1): the one thing a new
// member can start right away. Shown on 코스, first on 나의 AI 교육, and under
// the report, so finishing the registration leads somewhere (2026-12-29).

import Link from "next/link";

export default function OnlineCourseCard({ formal = false }: { formal?: boolean }) {
  return (
    <section className="nb-card px-5 py-5">
      <p className="mb-1 text-xs font-extrabold text-[var(--nb-pink-deep)]">온라인 과정</p>
      <p className="mb-3 text-[15px] leading-relaxed text-gray-800">
        {formal
          ? "내 속도로 미션을 하나씩 합니다. 한 미션은 10분 안팎입니다."
          : "내 속도로 미션을 하나씩 해요. 한 미션은 10분 안팎이에요."}
      </p>
      <Link href="/app/course" className="nb-btn nb-btn-primary block px-4 py-3 text-center text-[15px]">
        온라인 과정 · 레벨 1 시작하기
      </Link>
    </section>
  );
}
