"use client";

import { ArrowClockwise, ArrowDown, ArrowUp, Check, Clipboard, DotsSixVertical, DotsThree, DownloadSimple, Export, PencilSimple, Plus, Shuffle, SlidersHorizontal, Trash } from "@phosphor-icons/react";
import { useId, useRef, useState } from "react";
import type { OutcomeItem, OutcomeSection, SocialContent } from "@/lib/contracts";
import { addOutcomeItem, removeOutcomeItem, updateOutcomeItem } from "../../lib/outcome/operations";
import { ContentAttribution, creatorLabel, webUrl } from "@/components/discovery/ContentAttribution";
import { ContentPreview } from "@/components/discovery/ContentPreview";
import { markdownFor, moveItem } from "@/components/lib/journey";
import { selectOutcomeSource, separatePersonalNotes } from "@/components/lib/outcomeEvidence";
import type { OutcomeWithNotes, PersonalNote } from "@/components/lib/outcomeEvidence";
import { outcomeLabels } from "@/components/lib/themes";

function EvidenceCards({ ids, content }: { ids: string[]; content: SocialContent[] }) {
  if (ids.length === 0) return null;
  return (
    <section className="evidence-cards">
      <h5>Supporting posts ({ids.length})</h5>
      <div className="stack">
        {[...new Set(ids)].map((id) => {
          const source = content.find((item) => item.id === id);
          return source ? <ContentAttribution key={id} content={source} /> : <p key={id} className="muted">Source unavailable.</p>;
        })}
      </div>
    </section>
  );
}

function AddItem({ content, add, timeline }: { content: SocialContent[]; add: (item: OutcomeItem) => void; timeline: boolean }) {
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
      <div><button className="pill" disabled={!title.trim() || !source}><Plus size={17} /> {timeline ? "Add stop" : "Add item"}</button></div>
    </form>
  );
}

function BoardItem({ item, index, section, content, template, editing, change, remove, move, drag, drop, requestAlternative }: {
  item: OutcomeItem; index: number; section: OutcomeSection; content: SocialContent[]; template: string; editing: boolean;
  change: (item: OutcomeItem) => void; remove: () => void; move: (direction: number) => void; requestAlternative: (id: string) => void;
  drag: (active: boolean) => void; drop: () => void;
}) {
  const source = content.find((post) => post.id === item.supportingContentIds[0]);
  const replacements = content.filter((post) => !item.supportingContentIds.includes(post.id));
  return (
    <article className="board-item stack" onDragOver={(event) => { if (editing) event.preventDefault(); }}
      onDrop={(event) => { if (editing) { event.preventDefault(); drop(); } }}>
      {template === "timeline" && <span className="eyebrow accent-text">Stop {String(index + 1).padStart(2, "0")}</span>}
      {template === "timeline" && source && <div className="outcome-stop-preview source-thumbnail">
        <ContentPreview content={source} sizes="140px" />
      </div>}
      {template === "masonry" && source && <div className="source-thumbnail"><ContentPreview content={source} sizes="240px" /></div>}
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
      {editing && <><div className="row" aria-label={`Edit ${item.title}`} role="group">
        <span className="drag-handle" aria-hidden="true" draggable onDragStart={(event) => {
          event.dataTransfer.setData("text/plain", item.id);
          event.dataTransfer.effectAllowed = "move";
          drag(true);
        }} onDragEnd={() => drag(false)}><DotsSixVertical size={22} /></span>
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
      </label>}</>}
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
  const [editing, setEditing] = useState(false);
  const dragged = useRef<{ section: string; item: string }>(null);
  const outcome = separatePersonalNotes(storedOutcome);
  const { personalNotes } = outcome;
  const template = outcome.type === "itinerary" ? "timeline" : outcome.type === "mood_board" ? "masonry" : "plan";
  const itemCount = outcome.sections.reduce((count, section) => count + section.items.length, 0);
  const evidenceIds = new Set(outcome.sections.flatMap((section) => [
    ...section.supportingContentIds,
    ...section.items.flatMap((item) => [...item.supportingContentIds, ...item.tasks.flatMap((task) => task.supportingContentIds)]),
  ]));
  const sources = content.filter(({ id }) => evidenceIds.has(id));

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
          <h2 className="section-heading">{outcomeLabels[outcome.type]}</h2>
          <p className="eyebrow">{itemCount} {itemCount === 1 ? "idea" : "ideas"} · {sources.length} supporting {sources.length === 1 ? "post" : "posts"}</p>
        </div>
        {sources.length > 0 && <div className="outcome-cover-preview source-thumbnail">
          <ContentPreview content={sources[0]} sizes="(max-width: 48rem) 75vw, 390px" />
        </div>}
      </header>
      <div className="board-toolbar row" role="group" aria-label="Outcome actions">
        <button className="pill" type="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>
          {editing ? <Check size={22} /> : <PencilSimple size={22} />}{editing ? "Done" : "Edit"}</button>
        <details className="export-menu">
          <summary className="pill"><Export size={22} /> Share</summary>
          <div className="stack">
            <button type="button" className="pill" onClick={copyMarkdown}><Clipboard size={17} /> Copy Markdown</button>
            <button type="button" className="pill" onClick={download}><DownloadSimple size={17} /> Download JSON</button>
          </div>
        </details>
        <details className="export-menu">
          <summary className="icon-button" aria-label="More outcome actions"><DotsThree size={24} /></summary>
          <div className="stack">
            <button type="button" className="pill" onClick={refine}><SlidersHorizontal size={18} /> Refine</button>
            <button type="button" className="pill" disabled={!content.length} onClick={refresh}><ArrowClockwise size={18} /> Refresh outcome</button>
          </div>
        </details>
      </div>
      {template === "timeline" && outcome.sections.length > 0 && <nav className="board-days" aria-label="Itinerary sections">
        {outcome.sections.map((section, index) => <a key={section.id} className="chip" href={`#${boardId}-day-${index}`}>
          {section.title.split(" — ")[0]}
        </a>)}
      </nav>}
      <p role="status" className="muted">{exportStatus}</p>
      {outcome.sections.length === 0 && <div className="stack">
        <p className="muted">There are no sections on this board yet.</p>
        <div><button type="button" className="pill" onClick={() => change({
          ...outcome, sections: [{ id: crypto.randomUUID(), title: "Ideas worth keeping", items: [], supportingContentIds: [] }],
        })}><Plus size={17} /> Add a section</button></div>
      </div>}
      {outcome.sections.map((section, index) => (
        <section key={section.id} className="outcome-section stack" id={`${boardId}-day-${index}`}>
          <h3>{section.title}</h3>
          <EvidenceCards ids={section.supportingContentIds} content={content} />
          {section.items.length === 0 && <p className="muted">Nothing on this section yet. Add an idea below.</p>}
          <div className={`board-${template}`}>
            {section.items.map((item, index) => (
              <BoardItem key={item.id} item={item} index={index} section={section} content={content} template={template} editing={editing}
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
                drag={(active) => { dragged.current = active ? { section: section.id, item: item.id } : null; }}
                drop={() => {
                  if (dragged.current?.section !== section.id || dragged.current.item === item.id) return;
                  const moving = section.items.find((entry) => entry.id === dragged.current?.item);
                  if (!moving) return;
                  const items = section.items.filter(({ id }) => id !== moving.id);
                  items.splice(index, 0, moving);
                  dragged.current = null;
                  change({
                    ...outcome,
                    itemOrder: { ...outcome.itemOrder, [section.id]: items.map(({ id }) => id) },
                    sections: outcome.sections.map((entry) => entry.id === section.id ? { ...entry, items } : entry),
                  });
                }}
                requestAlternative={requestAlternative} />
            ))}
          </div>
          <details className="add-stop" open={editing || undefined}>
            <summary className="pill"><Plus size={22} /> {template === "timeline" ? "Add a stop" : "Add an item"}</summary>
            <AddItem timeline={template === "timeline"} content={content} add={(item) => change(addOutcomeItem(outcome, section.id, item))} />
          </details>
        </section>
      ))}
      <PersonalNotes notes={personalNotes} change={(notes) => change({ ...outcome, personalNotes: notes })} />
    </section>
  );
}
