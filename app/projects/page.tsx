"use client";

import { ArrowRight, Compass, Folders, Trash } from "@phosphor-icons/react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { Project } from "@/lib/contracts";
import { webUrl } from "@/components/discovery/ContentAttribution";
import { labelsFor, themeFor } from "@/components/lib/themes";
import { Overlay } from "@/components/onboarding/Overlay";
import { useOutthere } from "@/components/providers/OutthereProvider";

function ProjectCard({ project, remove }: { project: Project; remove: () => void }) {
  const images = project.discovery.content.flatMap((post) => {
    const image = webUrl(post.thumbnailUrl) ?? webUrl(post.frames[0]?.url);
    return image ? [{ id: post.id, image }] : [];
  }).slice(0, 3);
  const items = project.outcome?.sections.reduce((sum, section) => sum + section.items.filter((item) => item.supportingContentIds.length > 0).length, 0) ?? 0;
  const href = `/?project=${encodeURIComponent(project.id)}`;
  return (
    <article className="panel project-card stack" data-theme={themeFor(project.intent.domain)}>
      <div className="row spread">
        <span className="eyebrow accent-text">{labelsFor(project.intent.domain).label}</span>
        <button className="icon-button" type="button" aria-label={`Delete ${project.title}`} onClick={remove}><Trash size={17} /></button>
      </div>
      {images.length ? <div className="project-collage">
        {images.map(({ id, image }) => <div className="source-thumbnail" key={id}><Image src={image} alt="" fill unoptimized sizes="220px" /></div>)}
      </div> : <div className="collage-empty"><Folders size={34} weight="duotone" className="accent-text" /></div>}
      <h2 className="section-heading">{project.title}</h2>
      <p className="muted">{items} {items === 1 ? "item" : "items"} · {project.savedContentIds.length} saved</p>
      <div className="row">
        <Link href={href} className="pill primary">Resume discovery <ArrowRight size={16} /></Link>
        <Link href={`${href}&view=outcome`} className="pill">Open outcome</Link>
      </div>
    </article>
  );
}

export default function ProjectsPage() {
  const { projects, hydrated, deleteProject } = useOutthere();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const toDelete = projects.find(({ id }) => id === deleteId);
  const ordered = [...projects].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  return (
    <main className="wrap page-section stack">
      <header>
        <p className="eyebrow accent-text">Your studio / 01</p>
        <h1 className="page-heading">My projects</h1>
        <p className="muted">Pick up an exploration where you left off, or open the ideas you kept.</p>
      </header>
      {!hydrated ? <p role="status" className="muted">Loading your projects…</p> : ordered.length > 0
        ? <div className="project-grid">{ordered.map((project) => <ProjectCard key={project.id} project={project} remove={() => setDeleteId(project.id)} />)}</div>
        : <section className="panel empty-state stack">
          <Folders size={38} className="accent-text" />
          <h2 className="section-heading">No projects, yet.</h2>
          <p className="muted">Start with something you&apos;re curious about. You can come back to it here anytime.</p>
          <Link className="pill primary" href="/"><Compass size={18} /> Start discovering</Link>
        </section>}
      {toDelete && <Overlay headingId="delete-heading" close={() => setDeleteId(null)}>
        <div className="stack">
          <h2 id="delete-heading" className="section-heading">Delete this project?</h2>
          <p className="muted">This removes {toDelete.title}, its outcome, and the posts saved to it from this device.</p>
          <div className="row">
            <button type="button" className="pill" onClick={() => setDeleteId(null)}>Cancel</button>
            <button type="button" className="pill primary" onClick={() => { deleteProject(toDelete.id); setDeleteId(null); }}>Delete project</button>
          </div>
        </div>
      </Overlay>}
    </main>
  );
}
