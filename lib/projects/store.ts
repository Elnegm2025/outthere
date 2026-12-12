import type { ProjectStore } from "../contracts";

function notImplemented(): never {
  throw new Error("Project persistence is not implemented.");
}

export const projectStore: ProjectStore = {
  list: notImplemented,
  get: notImplemented,
  save: notImplemented,
  remove: notImplemented,
};
