import type { Claim, ContentAnalyzer, ContentClusterer, DiscoveryTask, Entity, Evidence, SocialContent } from "../contracts";
import { excerpt, type OrianeRow } from "../oriane/content";
import { matchTask, normalized, substantive, terms } from "./relevance";

type Passage = {
  text: string;
  source: "caption" | "transcript" | "ocr" | "metadata";
  timestampSeconds?: number;
};

function cleanPassages(passages: Passage[]) {
  const seen = new Set<string>();
  return passages.filter(({ text }) => {
    const key = text.trim().toLowerCase();
    if (key.length < 4 || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function passagesFor(content: SocialContent, row?: OrianeRow) {
  const passages: Passage[] = [];
  function add(source: Passage["source"], text?: string | null, timestampSeconds?: number) {
    if (text) passages.push({ source, text, timestampSeconds });
  }
  add("metadata", row?.title);
  add("caption", row?.caption ?? content.captionExcerpt);
  if (row) {
    for (const media of row.media) {
      add("caption", media.caption);
      for (const chunk of media.transcriptChunks ?? []) add("transcript", chunk.text, chunk.startSeconds);
      add("transcript", media.transcript);
      for (const frame of media.frames ?? []) add("ocr", frame.onScreenTextRegions?.map(({ text }) => text).join(" "), frame.timestampSeconds);
      add("ocr", media.onScreenText?.join(" "));
    }
  } else {
    add("transcript", content.transcriptExcerpt);
    for (const frame of content.frames) add("ocr", frame.ocrExcerpt, frame.timestampSeconds);
    add("ocr", content.ocrExcerpt);
  }
  return cleanPassages(passages);
}

function unavailable(contentId: string, suffix: string, text: string): Claim {
  const id = `${contentId}:${suffix}`;
  return { id, text, evidence: [{ id: `${id}:evidence`, kind: "unavailable", text, contentId }] };
}

export function analyzeWithSourceText(tasks: DiscoveryTask[], content: SocialContent, row?: OrianeRow) {
  const passages = passagesFor(content, row);
  const entities: Entity[] = [];
  const matched = tasks.flatMap((task) => {
    const matches = passages.flatMap((passage) => {
      const match = matchTask(task, passage.text);
      return match ? [{ passage, ...match }] : [];
    }).sort((a, b) => b.score - a.score);
    const bestPassage = matches[0];
    if (!bestPassage || matches.every(({ passage }) => passage.source === "ocr")
      && new Set(matches.flatMap(({ passage }) => passage.timestampSeconds ?? [])).size < 2) return [];
    entities.push({ id: task.id, name: task.label, kind: "idea", supportingContentIds: [content.id] });
    return [{ task, ...bestPassage }];
  }).sort((a, b) => b.score - a.score);

  const place = row?.locationName?.trim();
  if (matched.length && place && terms(place).length > 1 && passages.some(({ text }) =>
    ` ${normalized(substantive(text))} `.includes(` ${normalized(place)} `))) {
    entities.unshift({ id: `place:${normalized(place).replace(/ /g, "-")}`, name: place, kind: "place", supportingContentIds: [content.id] });
  }

  const prioritized = cleanPassages([
    ...matched.map(({ passage }) => passage),
    ...passages.filter(({ source }) => source !== "caption" || matched.length === 0),
  ]);
  const sourceTextByEvidenceId = new Map<string, string>();
  const claims: Claim[] = prioritized.slice(0, 3).flatMap((passage, index) => {
    const quote = excerpt(substantive(passage.text), 220);
    if (!quote) return [];
    const id = `${content.id}:excerpt:${index}`;
    const text = passage.source === "ocr" ? `On-screen text: “${quote}”` : `Creator's ${passage.source === "metadata" ? "title" : passage.source}: “${quote}”`;
    const evidence: Evidence = {
      id: `${id}:evidence`, contentId: content.id, text: quote, source: passage.source,
      kind: passage.source === "ocr" ? "observed" : "creator_statement",
      ...(Number.isFinite(passage.timestampSeconds) ? { timestampSeconds: passage.timestampSeconds } : {}),
    };
    sourceTextByEvidenceId.set(evidence.id, passage.text);
    return [{ id, text, evidence: [evidence] }];
  });
  if (!claims.length) claims.push(unavailable(content.id, "text-unavailable", "No readable source text was available."));
  if (content.frames.length) {
    const frame = content.frames[0];
    const id = `${content.id}:frame`;
    const text = "Oriane indexed a video frame at this timestamp.";
    claims.push({ id, text, evidence: [{ id: `${id}:evidence`, kind: "observed", source: "frame", text, timestampSeconds: frame.timestampSeconds, contentId: content.id }] });
  }
  if (!passages.some(({ source }) => source === "transcript")) {
    claims.push(unavailable(content.id, "transcript-unavailable", "Oriane did not return a transcript."));
  }
  const best = matched[0];
  const analysis = {
    contentId: content.id,
    relevance: best?.score ?? 0,
    reason: best ? `The ${best.passage.source === "ocr" ? "on-screen text" : best.passage.source === "metadata" ? "title" : best.passage.source} covers ${best.matches.join(", ")} for “${best.task.label}”.`
      : "No substantive source passage matched the discovery tasks.",
    tags: [...new Set(matched.flatMap(({ matches }) => matches))],
    claims,
    entities,
  };
  return { analysis, sourceTextByEvidenceId };
}

export function analyze(tasks: DiscoveryTask[], content: SocialContent, row?: OrianeRow) {
  return analyzeWithSourceText(tasks, content, row).analysis;
}

export const analyzeContent: ContentAnalyzer = async (intent, content) => analyze(intent.discoveryTasks, content);

export const clusterContent: ContentClusterer = (analyses) => {
  const ideas = new Map<string, Entity>();
  for (const { entities } of analyses) {
    for (const entity of entities) {
      const existing = ideas.get(entity.id);
      if (!existing) ideas.set(entity.id, { ...entity, supportingContentIds: [...entity.supportingContentIds] });
      else existing.supportingContentIds = [...new Set([...existing.supportingContentIds, ...entity.supportingContentIds])];
    }
  }
  return [...ideas.values()].map((entity) => ({
    id: `cluster:${entity.id}`, label: entity.name, entities: [entity], supportingContentIds: entity.supportingContentIds,
  }));
};
