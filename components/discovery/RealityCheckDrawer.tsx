"use client";

import { CircleNotch, ShieldCheck, X } from "@phosphor-icons/react";
import type { Evidence, RealityCheckResult } from "@/lib/contracts";
import { Overlay } from "@/components/onboarding/Overlay";
import { webUrl } from "./ContentAttribution";
import { ContentCard } from "./ContentCard";

const kindLabels: Record<Evidence["kind"], string> = {
  observed: "Observed",
  creator_statement: "Creator statement",
  verified_fact: "Verified fact",
  unavailable: "Unavailable",
};

export type RealityState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; result: RealityCheckResult };

export function RealityCheckDrawer({ state, close, retry }: { state: RealityState; close: () => void; retry: () => void }) {
  return (
    <Overlay headingId="reality-heading" close={close} drawer>
      <div className="stack">
        <div className="row spread">
          <span className="eyebrow row"><ShieldCheck size={19} className="accent-text" /> Verify the picture</span>
          <button type="button" className="icon-button" onClick={close} aria-label="Close Reality Check"><X size={19} /></button>
        </div>
        <h2 id="reality-heading" className="section-heading">Reality Check</h2>
        {state.status === "loading" && <p role="status" className="row muted"><CircleNotch className="spinner" size={20} /> Looking for supporting perspectives…</p>}
        {state.status === "error" && <>
          <p role="alert">{state.message}</p>
          <button type="button" className="pill" onClick={retry}>Retry Reality Check</button>
        </>}
        {state.status === "ready" && <>
          <div><span className="tag">{state.result.status === "unavailable" ? "Unavailable" : "Compared"}</span></div>
          <p>{state.result.summary}</p>
          {state.result.claims.length === 0 && <p className="muted">No supported claims were returned.</p>}
          {state.result.claims.map((claim) => (
            <article key={claim.id} className="panel stack">
              <h3>{claim.text}</h3>
              <ul className="stack">
                {claim.evidence.map((evidence) => {
                  const source = evidence.kind === "verified_fact" ? webUrl(evidence.sourceUrl) : null;
                  const record = state.result.content.find((item) => item.id === evidence.contentId);
                  const original = webUrl(record?.originalUrl);
                  return (
                    <li key={evidence.id} className="stack">
                      <div className="row"><span className="tag">{kindLabels[evidence.kind]}</span>
                        {(evidence.kind === "creator_statement" || evidence.kind === "observed") && <span className="eyebrow">{evidence.source}{evidence.timestampSeconds != null && ` · ${evidence.timestampSeconds}s`}</span>}
                      </div>
                      <p className="muted">{evidence.text}</p>
                      {(source || original) && <a href={source ?? original ?? undefined} target="_blank" rel="noreferrer" className="accent-text">View evidence source ↗</a>}
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
          {state.result.content.length > 0 && <>
            <h3 className="section-heading">Supporting posts</h3>
            <div className="source-grid">{state.result.content.map((content) => <ContentCard key={content.id} content={content} />)}</div>
          </>}
        </>}
      </div>
    </Overlay>
  );
}
