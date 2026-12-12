import { appendFileSync } from "node:fs";

async function main() {
  const key = process.env.ORIANE_API_KEY?.trim();
  if (!key) throw new Error("Set ORIANE_API_KEY in the environment for the free wallet check.");

  const response = await fetch("https://connect.oriane.xyz/rest/wallet?projection=default", {
    method: "GET",
    headers: { Authorization: `Bearer ${key}` },
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Oriane wallet returned HTTP ${response.status}.`);
  const { data, metadata } = await response.json();
  const { allowanceBalance, extraBalance } = data ?? {};
  if (![allowanceBalance, extraBalance].every((balance) => Number.isSafeInteger(balance) && balance >= 0)) {
    throw new Error("Oriane wallet returned invalid balances.");
  }
  const line = JSON.stringify({
    checkedAt: new Date().toISOString(),
    allowanceBalance,
    extraBalance,
    requestId: typeof metadata?.requestId === "string" && /^req_\w+$/.test(metadata.requestId) ? metadata.requestId : undefined,
  });
  appendFileSync(new URL("../.oriane-balance.jsonl", import.meta.url), line + "\n", { mode: 0o600, flush: true });
  console.log(line);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Oriane wallet check failed.");
  process.exitCode = 1;
});
