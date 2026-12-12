import type { Outcome, Project, SocialContent } from "../contracts";

export type ExportedSource = {
  id: string;
  platform: SocialContent["platform"];
  creatorHandle: string;
  creatorDisplayName: string | null;
  publishedAt: string;
  viewsCount: number;
  originalUrl: string | null;
  provenance: SocialContent["provenance"];
};

export type OutcomeExportPayload = {
  schemaVersion: 1;
  exportedAt: string;
  project: {
    id: string;
    title: string;
    domain: string;
    goal: string;
    rawIntent: string;
    outcomeType: Outcome["type"];
  };
  outcome: Outcome;
  sources: ExportedSource[];
};

function resolveSources(project: Project, outcome: Outcome): Map<string, SocialContent> {
  const referenced = new Set<string>();
  for (const section of outcome.sections) {
    for (const id of section.supportingContentIds) referenced.add(id);
    for (const item of section.items) {
      for (const id of item.supportingContentIds) referenced.add(id);
      for (const task of item.tasks) {
        for (const id of task.supportingContentIds) referenced.add(id);
      }
    }
  }

  const map = new Map<string, SocialContent>();
  for (const content of project.discovery.content) {
    if (referenced.has(content.id)) {
      map.set(content.id, content);
    }
  }
  return map;
}

function formatSourceCitation(content: SocialContent): string {
  const date = content.publishedAt.slice(0, 10);
  const label = `@${content.creator.handle} (${content.platform}, ${date})`;
  return content.originalUrl ? `[${label}](${content.originalUrl})` : label;
}

export function exportOutcomeMarkdown(project: Project): string {
  const outcome = project.outcome;
  if (!outcome) {
    return `# ${project.title}\n\nGoal: ${project.intent.goal}\n\n_No outcome generated yet._\n`;
  }

  const sources = resolveSources(project, outcome);
  const lines: string[] = [
    `# ${outcome.title}`,
    "",
    `- **Intent:** ${project.intent.rawIntent}`,
    `- **Domain:** ${project.intent.domain.replace(/_/g, " ")}`,
    `- **Format:** ${(outcome.format ?? outcome.type).replace(/_/g, " ")}`,
    "",
  ];

  for (const section of outcome.sections) {
    lines.push(`## ${section.title}`, "");
    if (section.items.length === 0) {
      lines.push("_No items in this section yet._", "");
      continue;
    }
    for (const item of section.items) {
      lines.push(`### ${item.title}`);
      if (item.description) {
        lines.push("", item.description);
      }
      if (item.tasks.length > 0) {
        lines.push("");
        for (const task of item.tasks) {
          const box = task.completed ? "x" : " ";
          lines.push(`- [${box}] ${task.title}`);
        }
      }
      const citations = item.supportingContentIds
        .map((id) => sources.get(id))
        .filter((c): c is SocialContent => Boolean(c))
        .map(formatSourceCitation);
      if (citations.length > 0) {
        lines.push("", `Sources: ${citations.join(" · ")}`);
      }
      lines.push("");
    }
  }

  if (sources.size > 0) {
    lines.push("## Supporting Social Sources", "");
    for (const content of sources.values()) {
      lines.push(
        `- ${formatSourceCitation(content)} — ${content.viewsCount.toLocaleString("en-US")} views · ${content.provenance.mode} (${content.provenance.requestId})`,
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

export function exportOutcomeJson(project: Project): string {
  if (!project.outcome) {
    throw new Error("Cannot export JSON: project has no outcome yet.");
  }

  const sources = resolveSources(project, project.outcome);
  const payload: OutcomeExportPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    project: {
      id: project.id,
      title: project.title,
      domain: project.intent.domain,
      goal: project.intent.goal,
      rawIntent: project.intent.rawIntent,
      outcomeType: project.outcome.type,
    },
    outcome: project.outcome,
    sources: Array.from(sources.values()).map((c) => ({
      id: c.id,
      platform: c.platform,
      creatorHandle: c.creator.handle,
      creatorDisplayName: c.creator.displayName,
      publishedAt: c.publishedAt,
      viewsCount: c.viewsCount,
      originalUrl: c.originalUrl,
      provenance: c.provenance,
    })),
  };

  return JSON.stringify(payload, null, 2);
}
