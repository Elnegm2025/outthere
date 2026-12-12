import type { RealityCheckResponse } from "@/lib/contracts";

export function POST(): Response {
  return Response.json(
    { ok: false, error: { code: "not_implemented", message: "Reality Check is not available yet." } } satisfies RealityCheckResponse,
    { status: 501 },
  );
}
