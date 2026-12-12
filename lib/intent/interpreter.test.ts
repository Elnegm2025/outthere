import { describe, expect, it } from "vitest";
import { interpretIntent, refineIntent } from "./interpreter";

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
