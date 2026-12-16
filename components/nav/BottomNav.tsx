"use client";

import { BookmarkSimple, Compass, FolderSimple, MagnifyingGlass, UserCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

const links = [
  { href: "/", label: "Discover", icon: Compass },
  { href: "/projects", label: "Projects", icon: FolderSimple },
  { href: "/saved", label: "Saved", icon: BookmarkSimple },
  { href: "/profile", label: "Profile", icon: UserCircle },
];
const tabHistory = new Map<string, { href: string; scroll: number }>();

export function BottomNav({ compact }: { compact: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    const outer = document.getElementById("screen-scroll");
    outer?.scrollTo({ top: tabHistory.get(pathname)?.scroll ?? 0, behavior: "instant" });
  }, [pathname]);
  return (
    <header className="nav-bar" data-compact={compact}>
      <span className="brand">OUTTHERE</span>
      <nav aria-label="Main navigation" className="nav-links liquid-glass">
        {links.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="nav-link" aria-current={pathname === href ? "page" : undefined}
            onNavigate={(event) => {
              tabHistory.set(pathname, { href: window.location.pathname + window.location.search,
                scroll: document.getElementById("screen-scroll")?.scrollTop ?? 0 });
              const saved = tabHistory.get(href);
              if (saved && saved.href !== href) {
                event.preventDefault();
                router.push(saved.href, { scroll: false });
              }
            }}>
            <Icon size={24} weight={pathname === href ? "fill" : "regular"} aria-hidden="true" /><span>{label}</span>
          </Link>
        ))}
      </nav>
      <button type="button" className="nav-search icon-button liquid-glass" aria-label="Search" onClick={() => {
        const input = document.getElementById("raw-intent");
        if (input) {
          input.focus({ preventScroll: true });
          input.scrollIntoView({ block: "center" });
        } else router.push("/?search=1");
      }}><MagnifyingGlass size={24} aria-hidden="true" /></button>
    </header>
  );
}
