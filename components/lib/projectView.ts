const prefix = "outthere:project-view:";

export function projectHref(id: string) {
  let view = "";
  try { if (localStorage.getItem(prefix + id) === "outcome") view = "&view=outcome"; } catch {}
  return `/?project=${encodeURIComponent(id)}${view}`;
}

export function rememberProjectView(id: string, view: string) {
  try { localStorage.setItem(prefix + id, view); } catch {}
}
