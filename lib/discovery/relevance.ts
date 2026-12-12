import type { DiscoveryTask } from "../contracts";

export type EvidenceTask = DiscoveryTask & { instructionalTopic?: string };

const stop = new Set("a an and are as at be best by do does doing find for from how i in into is it like me my new of on or real social some that the thing things this through to top use using video videos want what where with your ideas idea practical inspiration guide guides options option examples example plan planning look looks".split(" "));
const changeActions = new Set(["makeover", "refresh", "upgrade", "redesign", "renovation", "renovate", "remodel", "transformation", "transform"]);
const instructionalTerms = /\b(?:how to|step by step|tutorial|recipe)\b/;

export function normalized(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function isInstructionalQuery(text: string) {
  return instructionalTerms.test(normalized(text));
}

export function substantive(text: string) {
  return text.replace(/https?:\/\/\S+|[#@][\p{L}\p{N}_.-]+/gu, " ").trim();
}

export function terms(text: string) {
  return [...new Set(normalized(text).split(" ").filter((word) => word.length > 2 && !stop.has(word))
    .map((word) => word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word))];
}

export function matchTask(task: EvidenceTask, evidence: string, includeInstructional = true) {
  const passage = substantive(evidence);
  const text = normalized(passage);
  if (!text) return null;
  const found = new Set(terms(text));
  const alternatives = [...task.queries.map(({ text }) => text), task.label, task.objective];
  let best: { score: number; matches: string[] } | null = null;
  for (const query of alternatives) {
    const phrase = normalized(query);
    const wanted = terms(query);
    const matches = wanted.filter((word) => found.has(word));
    if (!matches.length) continue;
    const exact = ` ${text} `.includes(` ${phrase} `);
    const topics = wanted.filter((word) => !changeActions.has(word));
    if (!exact && (topics.length < 2 || !topics.every((word) => found.has(word)))) continue;
    const score = exact ? 0.86 + Math.min(0.12, matches.length * 0.03) : 0.71;
    if (!best || score > best.score) best = { score, matches };
  }
  if (best || !includeInstructional || !task.instructionalTopic) return best;
  const topic = terms(task.instructionalTopic);
  const instructions = instructionalTerms.test(text)
    || (passage.match(/(?:^|[.:!?\n])\s*\d+\.\s+\p{Lu}/gu)?.length ?? 0) >= 2;
  return instructions && topic.length > 0 && topic.every((word) => found.has(word))
    ? { score: 0.62, matches: topic } : null;
}
