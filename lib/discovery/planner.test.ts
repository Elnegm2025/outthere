import { expect, it, vi } from "vitest";
import { interpretIntentSync } from "../intent/interpreter";
import { createProjectFromIntent } from "../projects/store";
import { applyReaction } from "../ranking/reactions";
import { runDiscovery } from "./engine";
import { discoveryScope, planDiscovery } from "./planner";

vi.mock("server-only", () => ({}));

it("replans around an edited travel destination and finds genuine posts there", async () => {
  const { intent } = interpretIntentSync({ rawIntent: "Plan a trip to Kyoto focused on beach clubs and nightlife." });
  expect(intent.constraints.destination).toBe("Kyoto");
  const input = { intent, preferences: { destination: "Bali" } };
  const plan = planDiscovery(input);
  expect(JSON.stringify(plan.tasks)).not.toMatch(/kyoto/i);
  const result = await runDiscovery(plan.tasks, undefined, undefined, discoveryScope(input));
  expect(result.content.some(({ creator }) => creator.handle === "rnbsundaysbali")).toBe(true);
});

it.each(["more_like_this", "alternatives"] as const)("keeps the post-specific %s task after a destination edit", async (type) => {
  const { intent } = interpretIntentSync({ rawIntent: "Plan a trip to Kyoto focused on beach clubs and nightlife." });
  const preferences = { destination: "Bali" };
  const input = { intent, preferences };
  const discovery = await runDiscovery(planDiscovery(input).tasks, undefined, undefined, discoveryScope(input));
  const contentId = discovery.content[0].id;
  const project = applyReaction({ ...createProjectFromIntent(intent), discovery, preferences }, {
    id: "reaction", type, contentId, createdAt: "2026-01-01T00:00:00Z",
  });
  const followUp = project.intent.discoveryTasks.at(-1)!;
  expect(followUp.id).toMatch(/^followup-/);
  const { tasks } = planDiscovery(project);
  expect(tasks).toEqual(expect.arrayContaining([expect.objectContaining({ id: followUp.id })]));
  expect(JSON.stringify(tasks.find(({ id }) => id === followUp.id))).not.toMatch(/kyoto/i);
});

it.each(["more_like_this", "alternatives"] as const)("keeps %s within six categories after the interpreter applies a destination edit", async (type) => {
  const preferences = { destination: "Bali", interests: ["food", "nightlife", "nature", "culture"] };
  const { intent } = interpretIntentSync({ rawIntent: "Plan a trip to Kyoto.", answers: preferences });
  expect(intent.constraints.destination).toBe("Bali");
  expect(intent.discoveryTasks).toHaveLength(6);
  const input = { intent, preferences };
  const discovery = await runDiscovery(planDiscovery(input).tasks, undefined, undefined, discoveryScope(input));
  const project = applyReaction({ ...createProjectFromIntent(intent), discovery, preferences }, {
    id: "reaction", type, contentId: discovery.content[0].id, createdAt: "2026-01-01T00:00:00Z",
  });
  const followUp = project.intent.discoveryTasks.at(-1)!;
  expect(followUp.id).toMatch(/^followup-/);
  const { tasks } = planDiscovery(project);
  expect(tasks).toHaveLength(6);
  expect(tasks.some(({ id }) => id === followUp.id)).toBe(true);
});
