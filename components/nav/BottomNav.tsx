"use client";

import { BookmarkSimple, Compass, Folders, Sparkle, UserCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const links = [
  { href: "/", label: "Discover", icon: Compass },
  { href: "/projects", label: "My projects", icon: Folders },
  { href: "/saved", label: "Saved", icon: BookmarkSimple },
  { href: "/profile", label: "Profile", icon: UserCircle },
];

export function BottomNav() {
  const pathname = usePathname();
  useEffect(() => {
    document.getElementById("screen-scroll")?.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);
  return (
    <header className="nav-bar">
      <Link href="/" className="brand"><Sparkle size={22} weight="fill" /> OUTTHERE</Link>
      <nav aria-label="Main navigation" className="nav-links">
        {links.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="nav-link" aria-current={pathname === href ? "page" : undefined}>
            <Icon size={20} weight={pathname === href ? "fill" : "regular"} /> {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
