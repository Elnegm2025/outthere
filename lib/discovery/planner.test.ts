import { expect, it, vi } from "vitest";
import { interpretIntentSync } from "../intent/interpreter";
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
