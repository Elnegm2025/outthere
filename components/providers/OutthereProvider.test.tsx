import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OutthereProvider, useOutthere } from "./OutthereProvider";

function profileActions() {
  let actions: ReturnType<typeof useOutthere> | undefined;
  function ReadActions() {
    actions = useOutthere();
    return null;
  }
  renderToStaticMarkup(<OutthereProvider><ReadActions /></OutthereProvider>);
  if (!actions) throw new Error("Profile actions were not rendered.");
  return actions;
}

afterEach(() => vi.unstubAllGlobals());

describe("profile persistence", () => {
  it("reports success for profile saves and onboarding with initially empty storage", () => {
    let raw: string | null = null;
    vi.stubGlobal("localStorage", {
      getItem: () => raw,
      setItem: (_key: string, value: string) => { raw = value; },
    });
    const { setProfile, completeOnboarding } = profileActions();

    expect(setProfile({ language: "Italian" })).toBe(true);
    expect(completeOnboarding()).toBe(true);
    expect(JSON.parse(raw ?? "null")).toMatchObject({ language: "Italian", onboarded: true });
  });

  it("reports failed writes and retains both changes in memory for a later save", () => {
    let raw = JSON.stringify({ budget: "Flexible" });
    const setItem = vi.fn<(key: string, value: string) => void>(() => { throw new Error("Storage unavailable"); });
    vi.stubGlobal("localStorage", { getItem: () => raw, setItem });
    const { setProfile, completeOnboarding } = profileActions();

    expect(setProfile({ language: "Arabic" })).toBe(false);
    expect(completeOnboarding({ interests: ["Travel"] })).toBe(false);
    expect(JSON.parse(raw)).toEqual({ budget: "Flexible" });

    setItem.mockImplementation((_key, value) => { raw = value; });
    expect(setProfile({ discoveryStyle: "Hidden gems" })).toBe(true);
    expect(JSON.parse(raw)).toEqual({
      budget: "Flexible", language: "Arabic", onboarded: true, interests: ["Travel"], discoveryStyle: "Hidden gems",
    });
  });
});
