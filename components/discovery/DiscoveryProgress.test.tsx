import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DiscoveryProgress } from "./DiscoveryProgress";
import type { DiscoveryStage } from "./DiscoveryProgress";

const plan = { tasks: [{ id: "test", label: "Planned task", objective: "Search one topic", queries: [] }] };
const timestamps = { startedAt: "2026-01-01T00:00:00.000Z", finishedAt: "2026-01-01T00:00:01.200Z" };
const stages: DiscoveryStage[] = [
  { id: "understanding", status: "done", detail: "Read the request", ...timestamps },
  { id: "perspectives", status: "skipped", detail: "Not requested", ...timestamps },
  { id: "curating", status: "failed", detail: "Ranking did not finish", ...timestamps },
];

describe("DiscoveryProgress", () => {
  it("uses reported statuses, details and elapsed time", () => {
    const markup = renderToStaticMarkup(<DiscoveryProgress plan={plan} pending={false} stages={stages} />);
    for (const label of ["Understanding your vibe", "Read the request", "Finding different perspectives", "Not requested",
      "Curating your collection", "Ranking did not finish", "Done · 1.2 s", "Skipped · 1.2 s", "Failed · 1.2 s"]) {
      expect(markup).toContain(label);
    }
  });

  it("renders a pending message without projecting task or stage completion", () => {
    const markup = renderToStaticMarkup(<DiscoveryProgress plan={plan} pending stages={stages} />);
    expect(markup).toContain("Waiting for discovery results.");
    expect(markup).not.toContain("Planned task");
    expect(markup).not.toContain("Done");
  });

  it("shows the executed plan without stage telemetry", () => {
    const markup = renderToStaticMarkup(<DiscoveryProgress plan={plan} pending={false} />);
    expect(markup).toContain("Planned task");
    expect(markup).not.toContain("Understanding your vibe");
  });
});
