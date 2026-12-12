import type { IntentResponse } from "@/lib/contracts";

export function POST(): Response {
  return Response.json(
    { ok: false, error: { code: "not_implemented", message: "Intent interpretation is not available yet." } } satisfies IntentResponse,
    { status: 501 },
  );
}
