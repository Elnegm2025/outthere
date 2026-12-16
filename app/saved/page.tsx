"use client";

import { ArrowSquareOut, BookmarkSimple, CaretLeft } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import type { SocialPlatform } from "@/lib/contracts";
import { ContentCard } from "@/components/discovery/ContentCard";
import { ContentPreview } from "@/components/discovery/ContentPreview";
import { useOutthere } from "@/components/providers/OutthereProvider";

const filters = ["All", "instagram", "tiktok", "youtube"] as const;
type Filter = SocialPlatform | "All";
const labels: Record<Filter, string> = { All: "All", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };

export default function SavedPage() {
  const { projects, hydrated } = useOutthere();
  const [filter, setFilter] = useState<Filter>("All");
  const [selected, setSelected] = useState<string>();
  const saved = projects.flatMap((project) => project.discovery.content
    .filter((post) => project.savedContentIds.includes(post.id)).map((post) => ({ project, post })));
  const collection = projects.find(({ id }) => id === selected);
  const visible = saved.filter(({ project, post }) => project.id === selected && (filter === "All" || post.platform === filter));

  return (
    <main className="wrap page-section stack">
      <header>
        {collection && <button type="button" className="back-link" onClick={() => { setSelected(undefined); setFilter("All"); }}><CaretLeft size={22} /> Saved</button>}
        <h1 className="page-heading">{collection?.title ?? "Saved"}</h1>
      </header>
      {collection && <div className="row" role="group" aria-label="Filter saved posts by platform">
        {filters.map((item) => <button key={item} type="button" className="chip" aria-pressed={filter === item} onClick={() => setFilter(item)}>{labels[item]}</button>)}
      </div>}
      {!hydrated ? <p role="status" className="muted">Loading your saved posts…</p> : !collection && saved.length
        ? <div className="saved-collections">
          {projects.map((project) => {
            const posts = saved.filter((entry) => entry.project.id === project.id).map(({ post }) => post);
            return posts.length > 0 && <button type="button" className="idea-example" key={project.id} onClick={() => setSelected(project.id)}>
              <span className="saved-mosaic" data-single={posts.length === 1}>
                {posts.slice(0, 4).map((post) => <span className="source-thumbnail" key={post.id}><ContentPreview content={post} sizes="180px" /></span>)}
              </span>
              <strong>{project.title}</strong><span className="muted">{posts.length} {posts.length === 1 ? "post" : "posts"}</span>
            </button>;
          })}
        </div>
        : visible.length > 0 ? <div className="stack saved-items">
          {visible.map(({ project, post }) => (
            <div key={JSON.stringify([project.id, post.id])} className="panel stack">
              <ContentCard content={post} />
              <Link href={`/?project=${encodeURIComponent(project.id)}`} className="row accent-text">Open {project.title} <ArrowSquareOut size={17} /></Link>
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
