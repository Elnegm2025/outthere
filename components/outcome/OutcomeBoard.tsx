"use client";

import { ArrowClockwise, ArrowDown, ArrowUp, Clipboard, DownloadSimple, PencilSimple, Plus, ShareNetwork, Shuffle, SlidersHorizontal, Sparkle, Trash } from "@phosphor-icons/react";
import { useId, useState } from "react";
import type { OutcomeItem, OutcomeSection, SocialContent } from "@/lib/contracts";
import { addOutcomeItem, removeOutcomeItem, updateOutcomeItem } from "../../lib/outcome/operations";
import { creatorLabel, webUrl } from "@/components/discovery/ContentAttribution";
import { ContentCard } from "@/components/discovery/ContentCard";
import { ContentPreview } from "@/components/discovery/ContentPreview";
import { markdownFor, moveItem } from "@/components/lib/journey";
import { selectOutcomeSource, separatePersonalNotes } from "@/components/lib/outcomeEvidence";
import type { OutcomeWithNotes, PersonalNote } from "@/components/lib/outcomeEvidence";
import { outcomeLabels } from "@/components/lib/themes";

function EvidenceCards({ ids, content }: { ids: string[]; content: SocialContent[] }) {
  if (ids.length === 0) return null;
  return (
    <details className="evidence-cards">
      <summary>Supporting posts ({ids.length})</summary>
      <div className="source-grid">
        {[...new Set(ids)].map((id) => {
          const source = content.find((item) => item.id === id);
          return source ? <ContentCard key={id} content={source} /> : <p key={id} className="muted">Source unavailable.</p>;
        })}
      </div>
    </details>
  );
}

function AddItem({ content, add }: { content: SocialContent[]; add: (item: OutcomeItem) => void }) {
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState("");
  const source = selectOutcomeSource(content, selected);
  return (
    <form className="stack add-item" onSubmit={(event) => {
      event.preventDefault();
      if (!title.trim() || !source) return;
      add({ id: crypto.randomUUID(), title: title.trim(), supportingContentIds: [source.id], tasks: [] });
      setTitle("");
      setSelected("");
    }}>
      <label className="field-label">New item <input className="field" placeholder="Something worth keeping" value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
      {source ? <label className="field-label">Supporting post (required)
        <select className="field" value={source.id} required onChange={(event) => setSelected(event.target.value)}>
          {content.map((post) => <option key={post.id} value={post.id}>{creatorLabel(post)} · {post.platform}{post.captionExcerpt ? ` — ${post.captionExcerpt.slice(0, 55)}` : ""}</option>)}
        </select>
      </label> : <p className="muted">Discover a supporting post before adding an outcome item. You can add an unsourced personal note below.</p>}
      <div><button className="pill" disabled={!title.trim() || !source}><Plus size={17} /> Add item</button></div>
    </form>
  );
}

function BoardItem({ item, index, section, content, template, change, remove, move, requestAlternative }: {
  item: OutcomeItem; index: number; section: OutcomeSection; content: SocialContent[]; template: string;
  change: (item: OutcomeItem) => void; remove: () => void; move: (direction: number) => void; requestAlternative: (id: string) => void;
}) {
  const source = content.find((post) => post.id === item.supportingContentIds[0]);
  const replacements = content.filter((post) => !item.supportingContentIds.includes(post.id));
  return (
    <article className="board-item stack">
      {template === "timeline" && <span className="eyebrow accent-text">Stop {String(index + 1).padStart(2, "0")}</span>}
      {template === "timeline" && source && <div className="outcome-stop-preview source-thumbnail">
        <ContentPreview content={source} sizes="140px" />
      </div>}
      {template === "masonry" && source && <ContentCard content={source} />}
      <h4>{item.title}</h4>
      {item.description && <p className="muted">{item.description}</p>}
      {!!item.tasks.length && <ul className="stack">
        {item.tasks.map((task) => (
          <li key={task.id} className="stack">
            <label className="row task-label">
              <input type="checkbox" checked={!!task.completed} onChange={(event) => change({
                ...item, tasks: item.tasks.map((entry) => entry.id === task.id ? { ...entry, completed: event.target.checked } : entry),
              })} />
              <span>{task.title}</span>
            </label>
            {task.description && <p className="muted">{task.description}</p>}
            <EvidenceCards ids={task.supportingContentIds} content={content} />
          </li>
        ))}
      </ul>}
      <EvidenceCards ids={item.supportingContentIds} content={content} />
      <div className="row" aria-label={`Edit ${item.title}`} role="group">
        <button type="button" className="icon-button" disabled={index === 0} aria-label="Move item up" onClick={() => move(-1)}><ArrowUp size={16} /></button>
        <button type="button" className="icon-button" disabled={index === section.items.length - 1} aria-label="Move item down" onClick={() => move(1)}><ArrowDown size={16} /></button>
        <button type="button" className="icon-button" aria-label="Remove item" onClick={remove}><Trash size={16} /></button>
        {source && <button type="button" className="pill" onClick={() => requestAlternative(source.id)}><Shuffle size={16} /> Find alternatives</button>}
      </div>
      {replacements.length > 0 && <label className="field-label">Replace item with a discovered post
        <select className="field" value="" onChange={(event) => {
          const post = replacements.find((entry) => entry.id === event.target.value);
          if (post) change({ ...item, title: `Idea from ${creatorLabel(post)}`, description: post.captionExcerpt ?? undefined, supportingContentIds: [post.id], tasks: [] });
        }}>
          <option value="">Choose a post</option>
          {replacements.map((post) => <option key={post.id} value={post.id}>{creatorLabel(post)} · {post.platform}{post.captionExcerpt ? ` — ${post.captionExcerpt.slice(0, 55)}` : ""}</option>)}
        </select>
      </label>}
    </article>
  );
}

function PersonalNotes({ notes, change }: { notes: PersonalNote[]; change: (notes: PersonalNote[]) => void }) {
  const [draft, setDraft] = useState("");
  return (
    <section className="outcome-section stack">
      <h3>Personal notes (unsourced)</h3>
      <p className="muted">For your own thoughts. These notes aren’t evidence-backed outcome items.</p>
      {notes.length > 0 && <ul className="stack">
        {notes.map((note) => (
          <li className="board-item row spread" key={note.id}>
            <p className="personal-note">{note.text}</p>
            <button type="button" className="icon-button" aria-label="Remove personal note"
              onClick={() => change(notes.filter(({ id }) => id !== note.id))}><Trash size={16} /></button>
          </li>
        ))}
      </ul>}
      <form className="stack" onSubmit={(event) => {
        event.preventDefault();
        if (!draft.trim()) return;
        change([...notes, { id: crypto.randomUUID(), text: draft.trim() }]);
        setDraft("");
      }}>
        <label className="field-label">New personal note
          <textarea className="field" value={draft} required onChange={(event) => setDraft(event.target.value)} />
        </label>
        <div><button className="pill" disabled={!draft.trim()}><Plus size={17} /> Add note</button></div>
      </form>
    </section>
  );
}

export function OutcomeBoard({ outcome: storedOutcome, content, change, requestAlternative, refresh, refine }: {
  outcome: OutcomeWithNotes; content: SocialContent[]; change: (outcome: OutcomeWithNotes) => void; requestAlternative: (id: string) => void;
  refresh: () => void;
  refine: () => void;
}) {
  const boardId = useId();
  const [exportStatus, setExportStatus] = useState("");
  const outcome = separatePersonalNotes(storedOutcome);
  const { personalNotes } = outcome;
  const template = outcome.type === "itinerary" ? "timeline" : outcome.type === "mood_board" ? "masonry" : "plan";
  const itemCount = outcome.sections.reduce((count, section) => count + section.items.length, 0);
  const evidenceIds = new Set(outcome.sections.flatMap((section) => [
    ...section.supportingContentIds,
    ...section.items.flatMap((item) => [...item.supportingContentIds, ...item.tasks.flatMap((task) => task.supportingContentIds)]),
  ]));
  const sources = content.filter(({ id }) => evidenceIds.has(id));
  const editTarget = `${boardId}-sections`;

  async function copyMarkdown() {
    try {
      const markdown = markdownFor(outcome, (id) => {
        const post = content.find((item) => item.id === id);
        const link = webUrl(post?.originalUrl);
        return link ? `<${link}>` : post ? `${creatorLabel(post)} (${post.platform}; link unavailable)` : "Source unavailable";
      });
      const notes = personalNotes.length ? `\n\n## Personal notes (unsourced)\n\n${personalNotes.map(({ text }) => text).join("\n\n")}` : "";
      await navigator.clipboard.writeText(markdown + notes);
      setExportStatus("Markdown copied.");
    } catch {
      setExportStatus("Could not copy Markdown. Download JSON instead.");
    }
  }

  function download() {
    const { personalNotes: notes, ...exportedOutcome } = outcome;
    const blob = new Blob([JSON.stringify({ outcome: exportedOutcome, personalNotes: notes, content: sources }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "outthere-outcome.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportStatus("JSON export downloaded.");
  }

  return (
    <section className="stack outcome-board" aria-label="Editable outcome board">
      <header className="outcome-cover">
        <div className="outcome-cover-copy stack">
          <div className="row">
            <Sparkle size={19} weight="fill" className="accent-text" aria-hidden="true" />
            <span className="eyebrow accent-text">{outcomeLabels[outcome.type]}</span>
          </div>
          <h2 className="section-heading">{template === "timeline" ? "Day by day" : template === "masonry" ? "Your design collection" : "Your next steps"}</h2>
          <p className="eyebrow">{itemCount} {itemCount === 1 ? "idea" : "ideas"} · {sources.length} supporting {sources.length === 1 ? "post" : "posts"}</p>
        </div>
        {sources.length > 0 && <div className="outcome-cover-preview source-thumbnail">
          <ContentPreview content={sources[0]} sizes="(max-width: 48rem) 75vw, 390px" />
        </div>}
      </header>
      {template === "timeline" && outcome.sections.length > 0 && <nav className="board-days" aria-label="Itinerary sections">
        {outcome.sections.map((section, index) => <a key={section.id} className="chip" href={`#${boardId}-day-${index}`}>
          {section.title.split(" — ")[0]}
        </a>)}
      </nav>}
      <p role="status" className="muted">{exportStatus}</p>
      {outcome.sections.length === 0 && <div className="stack" id={editTarget} tabIndex={-1}>
        <p className="muted">There are no sections on this board yet.</p>
        <div><button type="button" className="pill" onClick={() => change({
          ...outcome, sections: [{ id: crypto.randomUUID(), title: "Ideas worth keeping", items: [], supportingContentIds: [] }],
        })}><Plus size={17} /> Add a section</button></div>
      </div>}
      {outcome.sections.map((section, index) => (
        <section key={section.id} className="outcome-section stack" id={`${boardId}-day-${index}`}>
          <h3 id={index === 0 ? editTarget : undefined} tabIndex={index === 0 ? -1 : undefined}>{section.title}</h3>
          <EvidenceCards ids={section.supportingContentIds} content={content} />
          {section.items.length === 0 && <p className="muted">Nothing on this section yet. Add an idea below.</p>}
          <div className={`board-${template}`}>
            {section.items.map((item, index) => (
              <BoardItem key={item.id} item={item} index={index} section={section} content={content} template={template}
                change={(next) => change(updateOutcomeItem(outcome, section.id, item.id, next))}
                remove={() => change({
                  ...removeOutcomeItem(outcome, section.id, item.id),
                  removedItemIds: [...(outcome.removedItemIds ?? []), item.id],
                })}
                move={(direction) => {
                  const items = moveItem(section.items, index, direction);
                  change({
                    ...outcome,
                    itemOrder: { ...outcome.itemOrder, [section.id]: items.map(({ id }) => id) },
                    sections: outcome.sections.map((entry) => entry.id === section.id ? { ...entry, items } : entry),
                  });
                }}
                requestAlternative={requestAlternative} />
            ))}
          </div>
          <AddItem content={content} add={(item) => change(addOutcomeItem(outcome, section.id, item))} />
        </section>
      ))}
      <PersonalNotes notes={personalNotes} change={(notes) => change({ ...outcome, personalNotes: notes })} />
      <div className="board-toolbar row" role="group" aria-label="Outcome actions">
        <a className="pill" href={`#${editTarget}`}><PencilSimple size={18} /> Edit</a>
        <button type="button" className="pill" onClick={refine}><SlidersHorizontal size={18} /> Refine</button>
        <button type="button" className="pill toolbar-refresh" disabled={!content.length} onClick={refresh}>
          <ArrowClockwise size={18} aria-hidden="true" /><span>Refresh outcome</span>
        </button>
        <details className="export-menu">
          <summary className="pill"><ShareNetwork size={18} /> Share / Export</summary>
          <div className="stack">
            <button type="button" className="pill" onClick={copyMarkdown}><Clipboard size={17} /> Copy Markdown</button>
            <button type="button" className="pill" onClick={download}><DownloadSimple size={17} /> Download JSON</button>
          </div>
        </details>
      </div>
    </section>
  );
}
