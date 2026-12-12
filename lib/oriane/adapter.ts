import "server-only";
import type { OrianeAdapter } from "../contracts";

export const retrieveContent: OrianeAdapter = async () => {
  throw new Error("Oriane retrieval is not implemented.");
};
