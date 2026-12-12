import "server-only";
import { LiveUnavailable, sharedStore } from "../cache/shared-ledger.mjs";
import type { components, operations } from "./schema";
import { assertSpendingEnabled, reserveCredits, usesSharedLedger } from "./spending.mjs";

export type SearchBody = components["schemas"]["SearchContentsRequest.Body"];
export type Content = components["schemas"]["SearchContentsResponse.BasicResult.Body"];
export type DefaultContent = components["schemas"]["SearchContentsResponse.DefaultResult.Body"];
export type FullContent = components["schemas"]["SearchContentsResponse.FullResult.Body"];
export type Projection = "basic" | "default" | "full";
export type SearchResponse = operations["searchContents"]["responses"][200]["content"]["application/json"];
export type OrianeMetadata = SearchResponse["metadata"];
type Price = components["schemas"]["GetWalletPricingResponse.Body"];
type PricingResponse = operations["getWalletPricing"]["responses"][200]["content"]["application/json"];
type AssetResponse = operations["createAsset"]["responses"][201]["content"]["application/json"];
type WalletResponse = operations["getWallet"]["responses"][200]["content"]["application/json"];
type WorkspaceResponse = operations["getWorkspace"]["responses"][200]["content"]["application/json"];

const base = "https://connect.oriane.xyz";
const maxRows = 20;

export class Oriane {
  private readonly key: string;
  private quote?: Promise<{ prices: Price[]; balance: number }>;
  private reserved = 0;
  private requests = 0;
  #lease?: ReturnType<NonNullable<ReturnType<typeof sharedStore>>["acquire"]>;

  constructor(
    private readonly budget: number,
    private readonly session?: { id: string; limit: number },
    private readonly signal?: AbortSignal,
    private readonly requestContext?: Request,
    private readonly onLimit: Parameters<typeof sharedStore>[0] = () => {},
  ) {
    const key = process.env.ORIANE_API_KEY?.trim();
    if (!key) throw new Error("Set ORIANE_API_KEY in the server environment.");
    if (!Number.isSafeInteger(budget) || budget < 1) throw new Error("Invalid Oriane credit limit.");
    this.key = key;
  }

  async prepare() {
    await this.#prepare();
  }

  async #prepare() {
    if (!usesSharedLedger()) {
      assertSpendingEnabled();
      return;
    }
    const store = sharedStore(this.onLimit);
    if (!store) {
      throw new Error("Oriane paid requests are disabled.");
    }
    return this.#lease ??= store.acquire(this.requestContext);
  }

  async release() {
    await (await this.#lease?.catch(() => undefined))?.release();
  }

  async #request<T>(path: string, body?: unknown): Promise<T> {
    if (this.requests >= 16) throw new Error("Oriane request cap reached.");
    this.requests++;
    const timeout = AbortSignal.timeout(path.includes("sort=visualSimilarity") ? 45000 : 12000);
    const response = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: this.signal ? AbortSignal.any([timeout, this.signal]) : timeout,
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Oriane ${path.split("?")[0]} returned HTTP ${response.status}.`);
    return response.json() as Promise<T>;
  }

  private async verify() {
    const [workspace, wallet, pricing] = await Promise.all([
      this.#request<WorkspaceResponse>("/rest/workspace?projection=basic"),
      this.#request<WalletResponse>("/rest/wallet?projection=default"),
      this.#request<PricingResponse>("/rest/wallet/pricing"),
    ]);
    const data = wallet.data;
    if (!workspace.data?.id || data?.workspaceId !== workspace.data.id || !("allowanceBalance" in data)
      || !Number.isSafeInteger(data.allowanceBalance) || data.allowanceBalance < 0
      || !Number.isSafeInteger(data.extraBalance) || data.extraBalance < 0 || !Array.isArray(pricing.data)) {
      throw new Error("Oriane wallet or prices could not be verified.");
    }
    return { prices: pricing.data, balance: data.allowanceBalance + data.extraBalance };
  }

  async #reserve(reason: Price["reason"], unit: Price["unit"], quantity: number) {
    const lease = await this.#prepare();
    const { prices, balance } = await (this.quote ??= this.verify());
    const price = prices.find((row) => row.reason === reason && row.unit === unit)?.credits;
    if (!price || !Number.isSafeInteger(price) || price < 1) throw new Error("Oriane unit price unavailable.");
    const credits = price * quantity;
    this.signal?.throwIfAborted();
    if (this.reserved + credits > Math.min(this.budget, balance)) {
      if (lease) throw new LiveUnavailable("request_limit");
      throw new Error("Oriane credit cap would be exceeded.");
    }
    if (lease) {
      this.reserved += credits;
      const reservation = await lease.reserve(credits);
      const settle = async (used?: number) => {
        if (used === undefined || !Number.isSafeInteger(used) || used < 0 || used > credits) return;
        try {
          await reservation.settle(used);
        } catch {
          // The maximum remains reserved when settlement cannot be confirmed.
        }
      };
      return settle;
    }
    reserveCredits(credits, this.session?.id, this.session?.limit);
    this.reserved += credits;
  }

  async #paid<T>(path: string, body: unknown, settle?: (used?: number) => Promise<void>) {
    if (this.signal?.aborted || process.env.ORIANE_LIVE_ENABLED !== "true" || this.requests >= 16) {
      await settle?.(0);
      this.signal?.throwIfAborted();
      throw new Error("Oriane paid requests are disabled or the request cap was reached.");
    }
    return this.#request<T>(path, body);
  }

  async textAsset(text: string) {
    if (!text.trim() || text.length > 300) throw new Error("Provide a visual description up to 300 characters.");
    const settle = await this.#reserve("create_asset", "call", 1);
    const result = await this.#paid<AssetResponse>("/rest/assets", { type: "text", text }, settle);
    if (!result.metadata?.requestId || !/^ast_\w{28}$/.test(result.data?.id)) throw new Error("Unexpected Oriane asset response.");
    await settle?.(result.metadata.creditsConsumed);
    console.info("Oriane create_asset", result.metadata.requestId, result.metadata.creditsConsumed);
    return result;
  }

  async search(body: SearchBody, limit = 12, projection: Projection = "basic", sort = "publishedAt:desc") {
    if (!Number.isInteger(limit) || limit < 1 || limit > maxRows) throw new Error("Search limit must be 1–20.");
    const settle = await this.#reserve(`search_contents_${projection}`, "row", limit);
    const query = new URLSearchParams({ projection, limit: String(limit), sort });
    const result = await this.#paid<SearchResponse>(`/rest/contents/search?${query}`, body, settle);
    if (!result.metadata?.requestId || !Number.isFinite(result.metadata.timestamp)
      || !Array.isArray(result.data?.results) || result.data.results.length > limit) {
      throw new Error("Unexpected Oriane search response.");
    }
    await settle?.(result.metadata.creditsConsumed);
    console.info(`Oriane search_contents_${projection}`, result.metadata.requestId, result.metadata.creditsConsumed);
    return result;
  }
}
