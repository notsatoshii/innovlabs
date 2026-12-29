"use client";

// Fixed bottom tab bar for the /app shell. Five tabs; the one that is not
// built yet (커뮤니티) stays tappable (it opens a placeholder page) but
// renders greyed with a 준비 중 sticker. nb-disabled is deliberately NOT used
// here because it is non-interactive by contract.

import Link from "next/link";
import { usePathname } from "next/navigation";

interface Tab {
  href: string;
  label: string;
  icon: React.ReactNode;
  comingSoon?: boolean;
}

const ICON_PROPS = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const TABS: Tab[] = [
  {
    href: "/app/profile",
    label: "프로필",
    icon: (
      <svg {...ICON_PROPS}>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
      </svg>
    ),
  },
  {
    href: "/app/courses",
    label: "코스",
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
        <path d="M4 20.5V5.5" />
        <path d="M8 7h8" />
      </svg>
    ),
  },
  {
    href: "/app/education",
    label: "나의 AI 교육",
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M12 3l2.2 5.3L20 10l-5.8 1.7L12 17l-2.2-5.3L4 10l5.8-1.7z" />
        <path d="M19 17l.8 1.9 1.9.8-1.9.8L19 22l-.8-1.9-1.9-.8 1.9-.8z" />
      </svg>
    ),
  },
  {
    href: "/app/resources",
    label: "리소스",
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      </svg>
    ),
  },
  {
    href: "/app/community",
    label: "커뮤니티",
    comingSoon: true,
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M4 5h16v10H9l-5 4z" />
      </svg>
    ),
  },
];

/** The tab's own pages, and the online course (/app/course/…) under 코스 (review P2-4). */
function isActive(pathname: string, href: string): boolean {
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  return under(href) || (href === "/app/courses" && under("/app/course"));
}

export function TabBar() {
  const pathname = usePathname();

  // Inside a mission or the skip test the course player's own action bar sits
  // at the bottom of the screen, with the way back to the map in its header
  // (review fix pass 2026-11-22): the tab bar would cover its primary button.
  if (pathname.startsWith("/app/course/m/") || pathname === "/app/course/skip") return null;

  return (
    <nav
      aria-label="앱 메뉴"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--nb-line)] bg-[var(--nb-paper)] pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid w-full max-w-lg grid-cols-5">
        {TABS.map((tab) => {
          const active = isActive(pathname, tab.href);
          return (
            <li key={tab.href} className="relative">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={[
                  "flex h-16 flex-col items-center justify-center gap-1 px-1 text-[11px] leading-none",
                  active ? "font-extrabold" : "font-semibold",
                  tab.comingSoon ? "text-gray-600" : "text-[var(--nb-ink)]",
                ].join(" ")}
              >
                <span
                  className={[
                    "grid h-8 w-11 place-items-center rounded-lg",
                    active ? "bg-[var(--nb-yellow)] border border-[var(--nb-line)]" : "",
                    tab.comingSoon ? "opacity-50" : "",
                  ].join(" ")}
                >
                  {tab.icon}
                </span>
                <span className="whitespace-nowrap">{tab.label}</span>
              </Link>
              {tab.comingSoon && (
                <span
                  aria-hidden
                  className="nb-sticker pointer-events-none absolute right-1 top-1 px-1 py-0.5 text-[9px] leading-none"
                >
                  준비 중
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
