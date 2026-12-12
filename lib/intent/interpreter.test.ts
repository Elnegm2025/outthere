import { describe, expect, it } from "vitest";
import { discoverRequest } from "../discovery/request";
import { interpretIntent, interpretIntentSync, refineIntent } from "./interpreter";

const baliWithBudget = "I want to spend four days in Bali with friends, focused on beach clubs and nightlife, with a budget of AED 5,000.";

describe("custom natural-language intentions", () => {
  it.each(["May", "January", "December", "Friday", "Summer"])("does not treat %s as the trip destination", (when) => {
    expect(interpretIntentSync({ rawIntent: `Plan a Bali trip in ${when}` }).intent.constraints.destination).toBe("Bali");
    expect(interpretIntentSync({ rawIntent: `Plan a trip in ${when}` }).intent.constraints.destination).toBeUndefined();
  });

  it.each([
    "Which tortilla press to buy to make tacos",
    "Find the best pan to buy to cook risotto",
    "Help me compare pots to make ramen",
  ])("prioritizes product research for %s", (rawIntent) => {
    expect(interpretIntentSync({ rawIntent }).intent).toMatchObject({
      domain: "product_comparison",
      outcomeType: "comparison_board",
    });
  });

  it("keeps long extracted exclusions and other free text within discovery request limits", () => {
    const { intent } = interpretIntentSync({
      rawIntent: `Plan a trip to ${"B" + "a".repeat(250)} without ${"crowds ".repeat(60)}, excluding ${"queues ".repeat(30)}.`,
    });
    expect(intent.constraints.destination).toHaveLength(200);
    expect(intent.constraints.exclusions).toEqual([
      expect.stringMatching(/^without crowds/), expect.stringMatching(/^excluding queues/),
    ]);
    const exclusions = intent.constraints.exclusions as string[];
    expect(exclusions.every((item) => item.length <= 200)).toBe(true);
    expect(discoverRequest({ intent, preferences: {} })).toBe(true);
  });

  it("identifies the Bali trip's group, budget, and nightlife priorities without re-asking", () => {
    const { intent } = interpretIntentSync({ rawIntent: baliWithBudget });
    expect(intent).toMatchObject({
      goal: expect.stringMatching(/^Spend four days in Bali/),
      domain: "travel",
      outcomeType: "itinerary",
      constraints: { destination: "Bali", durationDays: 4, companions: "friends", budget: "elevated", budgetText: "AED 5,000" },
      preferences: { interests: ["nightlife"] },
      context: expect.stringContaining("AED 5,000"),
      clarifications: [],
      missingInfo: [],
      readyForDiscovery: true,
    });
    expect(intent.discoveryCategories).toEqual(intent.discoveryTasks.map(({ label }) => label));
    expect(intent.discoveryCategories).toContain("Nightlife & beach clubs in Bali");
  });

  it("makes over a living room around the sofa, not around a replacement", () => {
    const { intent } = interpretIntentSync({
      rawIntent: "Help me redesign my living room with warm minimalism and natural materials without replacing my existing sofa.",
    });
    expect(intent).toMatchObject({
      domain: "interior_design",
      outcomeType: "mood_board",
      constraints: { room: "living_room", exclusions: ["without replacing my existing sofa"] },
      preferences: { aesthetics: expect.arrayContaining(["warm_minimalism"]), materials: ["natural materials"] },
    });
    expect(intent.missingInfo).not.toContain("aesthetics");
    expect(intent.discoveryTasks.flatMap(({ queries }) => queries).some(({ text }) => /warm minimalism.*existing sofa/.test(text))).toBe(true);
  });

  it("plans unusual Dubai date-night activities without restaurant searches", () => {
    const { intent } = interpretIntentSync({
      rawIntent: "I want to discover unusual date-night experiences in Dubai that aren't restaurants.",
    });
    expect(intent).toMatchObject({
      domain: "experience",
      outcomeType: "experience_plan",
      constraints: { city: "Dubai", occasion: "date_night", exclusions: ["that aren't restaurants"] },
      preferences: { vibe: ["playful"] },
    });
    expect(intent.discoveryTasks.flatMap(({ queries }) => queries.map(({ text }) => text)).join(" ")).toMatch(/activities dubai/);
    expect(intent.discoveryCategories?.join(" ")).not.toMatch(/dining/i);
  });

  it("builds a home-cooking learning journey for authentic Japanese ramen", () => {
    const { intent, preferenceSchema } = interpretIntentSync({
      rawIntent: "I want to learn how to make authentic Japanese ramen at home.",
    });
    expect(intent).toMatchObject({
      domain: "food_cooking",
      outcomeType: "learning_journey",
      constraints: { cuisine: "Japanese", dish: "ramen", setting: "at_home" },
      preferences: { authenticity: "authentic" },
      missingInfo: ["skillLevel", "availableTime"],
      readyForDiscovery: false,
    });
    expect(preferenceSchema.controls.some(({ id }) => id === "skillLevel")).toBe(true);
    expect(intent.discoveryTasks.flatMap(({ queries }) => queries.map(({ text }) => text))).toContain("step by step recipe for authentic japanese ramen at home");
  });

  it("targets contemporary menswear to Dubai's climate without substituting a generic style", () => {
    const { intent } = interpretIntentSync({
      rawIntent: "I need inspiration for a contemporary men's wardrobe suitable for Dubai's climate.",
    });
    expect(intent).toMatchObject({
      domain: "fashion",
      outcomeType: "mood_board",
      constraints: { city: "Dubai", targetAudience: "menswear" },
      preferences: { style: ["contemporary"] },
      context: "Wardrobe for Dubai's climate",
    });
    expect(intent.missingInfo).not.toContain("style");
    expect(intent.discoveryTasks.flatMap(({ queries }) => queries).some(({ text }) => /contemporary menswear.*dubai's climate/.test(text))).toBe(true);
  });

  it("marks a detailed prompt with hyphenated duration and relaxed pace ready to discover", () => {
    const { intent } = interpretIntentSync({
      rawIntent: "Plan a five-day Bali trip for two friends with a total budget of AED 4,000, focused on local food and nightlife at a relaxed pace.",
    });
    expect(intent).toMatchObject({
      constraints: { destination: "Bali", durationDays: 5, companions: "friends", budgetText: "AED 4,000" },
      preferences: { pace: "relaxed", interests: expect.arrayContaining(["food", "nightlife"]) },
      clarifications: [],
      missingInfo: [],
      readyForDiscovery: true,
    });
  });

  it.each([
    ["900 EUR", "elevated"], ["EUR 900", "elevated"], ["£90", "budget"], ["80 GBP", "budget"],
    ["100,000 JPY", "moderate"], ["USD 6,500", "luxury"], ["€300.50", "moderate"], ["$150", "budget"],
  ])("preserves the original %s amount while assigning its discovery budget tier", (amount, tier) => {
    const { intent } = interpretIntentSync({ rawIntent: `Plan a trip to Ljubljana under ${amount}.` });
    expect(intent.constraints).toMatchObject({ destination: "Ljubljana", budget: tier, budgetText: amount });
  });

  it("keeps lodging and total budgets separate", () => {
    const { intent } = interpretIntentSync({
      rawIntent: "Plan four days in Lisbon with friends, focused on local food and live music, with a total budget of EUR 900 and 300 EUR for accommodation.",
    });
    expect(intent.constraints).toMatchObject({ destination: "Lisbon", durationDays: 4, companions: "friends", budgetText: "EUR 900", accommodationBudgetText: "300 EUR" });
    expect(intent.clarifications).toEqual([]);
    expect(intent.discoveryTasks.flatMap(({ queries }) => queries.map(({ text }) => text)).join(" ")).toMatch(/live music.*Lisbon/);
    const lodgingOnly = interpretIntentSync({ rawIntent: "Plan four days of nightlife in Lisbon with an accommodation budget of EUR 300." });
    expect(lodgingOnly.intent.constraints.budget).toBeUndefined();
    expect(lodgingOnly.intent.clarifications.map(({ id }) => id)).toContain("budget");
  });

  it.each([
    "Plan five days in Bali with a total budget of AED 4,000, flights cost AED 800 and AED 300 per night for a hotel.",
    "Plan five days in Bali for AED 300 per night for a hotel and AED 800 for flights, with an overall budget of AED 4,000.",
  ])("does not use airfare or nightly rates as the total budget in %s", (rawIntent) => {
    expect(interpretIntentSync({ rawIntent }).intent.constraints).toMatchObject({
      budget: "elevated",
      budgetText: "AED 4,000",
      accommodationBudgetText: "AED 300",
      flightBudgetText: "AED 800",
    });
  });

  it("does not infer a total budget from flight prices alone", () => {
    const { intent } = interpretIntentSync({ rawIntent: "Plan a five-day Bali trip with a flight budget of USD 700." });
    expect(intent.constraints.flightBudgetText).toBe("USD 700");
    expect(intent.constraints.budget).toBeUndefined();
  });

  it("preserves other answers when one is changed and does not re-ask an explicitly cleared preference", () => {
    const answers = { durationDays: 6, budget: "moderate", interests: ["music"] };
    const { intent } = interpretIntentSync({
      rawIntent: baliWithBudget,
      answers: { ...answers, interests: [] },
    });
    expect(intent.constraints).toMatchObject({ durationDays: 6, budget: "moderate", companions: "friends" });
    expect(intent.constraints.budgetText).toBeUndefined();
    expect(intent.preferences.interests).toBeUndefined();
    expect(intent.clarifications.map(({ id }) => id)).not.toContain("interests");
  });

  it("reports missing required information and rejects empty input", () => {
    const { intent } = interpretIntentSync({ rawIntent: "Plan a trip for the weekend" });
    expect(intent.missingInfo).toContain("destination");
    expect(intent.readyForDiscovery).toBe(false);
    expect(() => interpretIntentSync({ rawIntent: "   " })).toThrow("rawIntent must be a non-empty string.");
  });
});

describe("interpretIntent", () => {
  it("produces distinct domains, preference controls, discovery tasks, and outcome types for Bali, Japandi apartment, and date night", async () => {
    const [bali, japandi, dateNight] = await Promise.all([
      interpretIntent({ rawIntent: "I want five days in Bali focused on nightlife and food" }),
      interpretIntent({ rawIntent: "I want to redesign my apartment in Japandi style" }),
      interpretIntent({ rawIntent: "I want to plan an unforgettable date night" }),
    ]);

    // Distinct domains
    expect(bali.intent.domain).toBe("travel");
    expect(japandi.intent.domain).toBe("interior_design");
    expect(dateNight.intent.domain).toBe("experience");

    // Distinct outcome types
    expect(bali.intent.outcomeType).toBe("itinerary");
    expect(japandi.intent.outcomeType).toBe("mood_board");
    expect(dateNight.intent.outcomeType).toBe("experience_plan");

    // Extracted constraints & preferences
    expect(bali.intent.constraints.destination).toBe("Bali");
    expect(bali.intent.constraints.durationDays).toBe(5);
    expect(bali.intent.preferences.interests).toEqual(expect.arrayContaining(["nightlife", "food"]));

    expect(japandi.intent.constraints.room).toBe("whole_apartment");
    expect(japandi.intent.preferences.aesthetics).toContain("japandi");

    expect(dateNight.intent.constraints.occasion).toBe("date_night");
    expect(dateNight.intent.preferences.vibe).toContain("romantic");

    // Dynamic preference controls — no travel questions for non-travel intents
    const baliControlIds = bali.preferenceSchema.controls.map((c) => c.id);
    const japandiControlIds = japandi.preferenceSchema.controls.map((c) => c.id);
    const dateControlIds = dateNight.preferenceSchema.controls.map((c) => c.id);

    expect(baliControlIds).toEqual(expect.arrayContaining(["destination", "durationDays", "companions"]));
    expect(japandiControlIds).toEqual(expect.arrayContaining(["room", "aesthetics", "spaceConstraint", "renterFriendly"]));
    expect(japandiControlIds).not.toContain("destination");
    expect(japandiControlIds).not.toContain("durationDays");
    expect(dateControlIds).toEqual(expect.arrayContaining(["occasion", "vibe", "setting"]));
    expect(dateControlIds).not.toContain("destination");
    expect(dateControlIds).not.toContain("durationDays");

    // Distinct discovery tasks with both caption and visual strategies
    expect(bali.intent.discoveryTasks.length).toBeGreaterThanOrEqual(3);
    expect(japandi.intent.discoveryTasks.length).toBeGreaterThanOrEqual(4);
    expect(dateNight.intent.discoveryTasks.length).toBeGreaterThanOrEqual(3);

    const baliLabels = bali.intent.discoveryTasks.map((t) => t.label.toLowerCase()).join(" ");
    const japandiLabels = japandi.intent.discoveryTasks.map((t) => t.label.toLowerCase()).join(" ");
    const dateLabels = dateNight.intent.discoveryTasks.map((t) => t.label.toLowerCase()).join(" ");

    expect(baliLabels).toContain("bali");
    expect(baliLabels).toContain("nightlife");
    expect(japandiLabels).toContain("japandi");
    expect(japandiLabels).toContain("lighting");
    expect(dateLabels).toContain("date night");
  });

  it("supports additional lifestyle domains and an open-ended action_plan fallback", async () => {
    const [cooking, fashion, compare, business, openEnded] = await Promise.all([
      interpretIntent({ rawIntent: "I want to learn Italian cooking from scratch" }),
      interpretIntent({ rawIntent: "I want to improve my fashion style with a minimalist capsule wardrobe" }),
      interpretIntent({ rawIntent: "Compare espresso machines before buying under $600" }),
      interpretIntent({ rawIntent: "I want to discover business opportunities in pet care" }),
      interpretIntent({ rawIntent: "Help me organize a neighborhood rooftop film screening" }),
    ]);

    expect(cooking.intent.domain).toBe("food_cooking");
    expect(cooking.intent.outcomeType).toBe("learning_journey");
    expect(cooking.intent.constraints.cuisine).toBe("Italian");

    expect(fashion.intent.domain).toBe("fashion");
    expect(fashion.intent.outcomeType).toBe("mood_board");

    expect(compare.intent.domain).toBe("product_comparison");
    expect(compare.intent.outcomeType).toBe("comparison_board");
    expect(compare.intent.constraints.budget).toBe("moderate");

    expect(business.intent.domain).toBe("business_opportunity");
    expect(business.intent.outcomeType).toBe("opportunity_board");

    expect(openEnded.intent.domain).toBe("action_plan");
    expect(openEnded.intent.outcomeType).toBe("action_plan");
    expect(openEnded.intent.discoveryTasks.length).toBeGreaterThanOrEqual(2);
    expect(openEnded.preferenceSchema.controls.map((c) => c.id)).not.toContain("destination");
  });

  it("applies clarification answers, coerces types, and reduces open clarifications", async () => {
    const initial = await interpretIntent({ rawIntent: "I want to travel to Bali" });
    expect(initial.intent.clarifications.some((c) => c.id === "durationDays")).toBe(true);

    const answered = await interpretIntent({
      rawIntent: "I want to travel to Bali",
      answers: {
        durationDays: "7",
        interests: "food",
        budget: "moderate",
      },
    });

    expect(answered.intent.constraints.durationDays).toBe(7);
    expect(answered.intent.preferences.interests).toEqual(["food"]);
    expect(answered.intent.constraints.budget).toBe("moderate");
    expect(answered.intent.clarifications.length).toBeLessThan(initial.intent.clarifications.length);
    expect(answered.intent.confidence).toBeGreaterThan(initial.intent.confidence);
  });

  it("refines an existing intent while preserving its domain", async () => {
    const initial = await interpretIntent({ rawIntent: "I want to redesign my apartment in Japandi style" });
    const refined = await refineIntent(initial.intent, "renter friendly on a budget");

    expect(refined.intent.domain).toBe("interior_design");
    expect(refined.intent.constraints.renterFriendly).toBe(true);
    expect(refined.intent.constraints.budget).toBe("budget");
  });

  it("extracts destination rather than departure city, ignores learning verbs for hobby topics, and honors cleared answers", async () => {
    const parisToRome = await interpretIntent({ rawIntent: "Trip from Paris to Rome" });
    expect(parisToRome.intent.constraints.destination).toBe("Rome");

    const guitar = await interpretIntent({ rawIntent: "I want to start learning guitar" });
    expect(guitar.intent.domain).toBe("learning_hobby");
    expect(guitar.intent.constraints.topic).toBe("Guitar");
    expect(guitar.intent.discoveryTasks[0].queries[0].text).toContain("guitar");

    const cleared = await interpretIntent({
      rawIntent: "I want five days in Bali focused on nightlife and food",
      answers: { interests: [] },
    });
    expect(cleared.intent.preferences.interests).toBeUndefined();
    expect(cleared.intent.discoveryTasks.some((t) => t.id.includes("nightlife"))).toBe(false);
  });
});
