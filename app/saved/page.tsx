"use client";

import { ArrowUpRight, BookmarkSimple } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import type { SocialPlatform } from "@/lib/contracts";
import { ContentCard } from "@/components/discovery/ContentCard";
import { useOutthere } from "@/components/providers/OutthereProvider";

const filters = ["All", "instagram", "tiktok", "youtube"] as const;
type Filter = SocialPlatform | "All";
const labels: Record<Filter, string> = { All: "All", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };

export default function SavedPage() {
  const { projects, hydrated } = useOutthere();
  const [filter, setFilter] = useState<Filter>("All");
  const saved = projects.flatMap((project) => project.discovery.content
    .filter((post) => project.savedContentIds.includes(post.id)).map((post) => ({ project, post })));
  const visible = saved.filter(({ post }) => filter === "All" || post.platform === filter);

  return (
    <main className="wrap page-section stack">
      <header>
        <p className="eyebrow accent-text">Your studio / 02</p>
        <h1 className="page-heading">Saved</h1>
        <p className="muted">Real posts you wanted to come back to, all in one place.</p>
      </header>
      <div className="row" role="group" aria-label="Filter saved posts by platform">
        {filters.map((item) => <button key={item} type="button" className="chip" aria-pressed={filter === item} onClick={() => setFilter(item)}>{labels[item]}</button>)}
      </div>
      {!hydrated ? <p role="status" className="muted">Loading your saved posts…</p> : visible.length > 0
        ? <div className="saved-masonry">
          {visible.map(({ project, post }) => (
            <div key={JSON.stringify([project.id, post.id])} className="panel stack">
              <ContentCard content={post} />
              <Link href={`/?project=${encodeURIComponent(project.id)}`} className="row accent-text">Open {project.title} <ArrowUpRight size={15} /></Link>
            </div>
          ))}
        </div>
        : <section className="panel empty-state stack">
          <BookmarkSimple size={38} className="accent-text" />
          <h2 className="section-heading">{filter === "All" ? "Nothing saved yet." : `No ${labels[filter]} posts saved.`}</h2>
          <p className="muted">{filter === "All" ? "Tap Save on a discovery post to add it here." : "Try another platform or see your full collection."}</p>
          {filter === "All" ? <Link href="/" className="pill primary">Discover something</Link>
            : <button type="button" className="pill" onClick={() => setFilter("All")}>Show all platforms</button>}
        </section>}
    </main>
  );
}
