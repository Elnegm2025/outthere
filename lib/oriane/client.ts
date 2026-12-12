import "server-only";
import type { components, operations } from "./schema";

export type SearchBody = components["schemas"]["SearchContentsRequest.Body"];
export type Content = components["schemas"]["SearchContentsResponse.BasicResult.Body"];
export type Projection = "basic" | "default" | "full";
type SearchResponse = operations["searchContents"]["responses"][200]["content"]["application/json"];
type Price = components["schemas"]["GetWalletPricingResponse.Body"];
type PricingResponse = operations["getWalletPricing"]["responses"][200]["content"]["application/json"];
type AssetResponse = operations["createAsset"]["responses"][201]["content"]["application/json"];

const base = "https://connect.oriane.xyz";
const maxRows = 20;

export class Oriane {
  private readonly key: string;
  private prices?: Price[];
  private reserved = 0;
  private requests = 0;

  constructor(private readonly budget = 60) {
    const key = process.env.ORIANE_API_KEY?.trim();
    if (!key) throw new Error("Set ORIANE_API_KEY in the server environment.");
    if (!Number.isSafeInteger(budget) || budget < 1 || budget > 200) {
      throw new Error("Credit budget must be between 1 and 200.");
    }
    this.key = key;
  }

  private async request<T>(path: string, body?: unknown): Promise<T> {
    const attempts = body === undefined ? 2 : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (this.requests >= 8) throw new Error("Oriane request cap reached.");
      this.requests++;
      let response: Response;
      try {
        response = await fetch(base + path, {
          method: body === undefined ? "GET" : "POST",
          headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(path.includes("sort=visualSimilarity") ? 35000 : 12000),
          redirect: "error",
          cache: "no-store",
        });
      } catch {
        if (attempt + 1 === attempts) throw new Error("Oriane network request timed out or failed.");
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      if (response.ok) return response.json() as Promise<T>;
      if (attempt + 1 < attempts && [500, 502, 503, 504].includes(response.status)) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      throw new Error(`Oriane ${path.split("?")[0]} returned HTTP ${response.status}.`);
    }
    throw new Error("Oriane request failed.");
  }

  private async reserve(reason: Price["reason"], unit: Price["unit"], quantity: number) {
    this.prices ??= (await this.request<PricingResponse>("/rest/wallet/pricing")).data;
    const price = this.prices.find((row) => row.reason === reason && row.unit === unit)?.credits;
    if (!price || !Number.isSafeInteger(price) || price < 1) throw new Error("Oriane unit price unavailable.");
    if (this.reserved + price * quantity > this.budget) throw new Error("Oriane credit cap would be exceeded.");
    this.reserved += price * quantity;
  }

  async textAsset(text: string) {
    if (!text.trim() || text.length > 300) throw new Error("Provide a visual description up to 300 characters.");
    await this.reserve("create_asset", "call", 1);
    const result = await this.request<AssetResponse>("/rest/assets", { type: "text", text });
    return result.data.id;
  }

  async search(body: SearchBody, limit = 12, projection: Projection = "basic", sort = "visualSimilarity:desc") {
    if (!Number.isInteger(limit) || limit < 1 || limit > maxRows) throw new Error("Search limit must be 1–20.");
    await this.reserve(`search_contents_${projection}`, "row", limit);
    const query = new URLSearchParams({ projection, limit: String(limit), sort });
    const result = await this.request<SearchResponse>(`/rest/contents/search?${query}`, body);
    if (!Array.isArray(result.data?.results) || result.data.results.length > limit) {
      throw new Error("Unexpected Oriane search response.");
    }
    return result;
  }
}
