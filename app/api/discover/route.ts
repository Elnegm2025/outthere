import type { DiscoverResponse } from "@/lib/contracts";

export function POST(): Response {
  return Response.json(
    { ok: false, error: { code: "not_implemented", message: "Discovery is not available yet." } } satisfies DiscoverResponse,
    { status: 501 },
  );
}
