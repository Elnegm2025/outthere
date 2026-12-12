import { expect, it, vi } from "vitest";
import { POST as discover } from "./discover/route";
import { POST as interpret } from "./intent/route";
import { POST as realityCheck } from "./reality-check/route";

it.each([
  ["discovery", discover],
  ["intent interpretation", interpret],
  ["Reality Check", realityCheck],
] as const)("%s is explicitly unavailable and performs no network requests", async (_name, post) => {
  const fetch = vi.spyOn(globalThis, "fetch");
  try {
    const response = post();
    expect(fetch).not.toHaveBeenCalled();
    expect(response.status).toBe(501);
    expect(await response.json()).toEqual({
      ok: false,
      error: { code: "not_implemented", message: expect.any(String) },
    });
  } finally {
    fetch.mockRestore();
  }
});
