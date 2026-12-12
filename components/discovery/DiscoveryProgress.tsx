import { CheckCircle, CircleNotch, ListMagnifyingGlass, MinusCircle, WarningCircle } from "@phosphor-icons/react";
import type { DiscoveryPlan, DiscoveryStage } from "@/lib/contracts";

const labels = {
  understanding: "Understanding your vibe",
  discovering: "Discovering creator experiences",
  perspectives: "Finding different perspectives",
  curating: "Curating your collection",
};
const statuses = {
  done: { label: "Done", Icon: CheckCircle },
  skipped: { label: "Skipped", Icon: MinusCircle },
  failed: { label: "Failed", Icon: WarningCircle },
};

function duration(startedAt: string, finishedAt: string) {
  const ms = Date.parse(finishedAt) - Date.parse(startedAt);
  if (!Number.isFinite(ms) || ms < 0) return null;
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function DiscoveryProgress({ plan, pending, stages }: { plan: DiscoveryPlan; pending: boolean; stages?: DiscoveryStage[] }) {
  return (
    <section className="panel stack discovery-progress" aria-busy={pending} aria-labelledby="progress-heading">
      <div className="row accent-text">
        {pending ? <CircleNotch size={21} className="spinner" aria-hidden="true" /> : <ListMagnifyingGlass size={21} aria-hidden="true" />}
        <p className="eyebrow" role="status">{pending ? "Discovery in progress" : "Discovery plan"}</p>
      </div>
      <h2 id="progress-heading" className="section-heading">{pending ? "Looking for real perspectives." : stages?.length ? "How we found your collection." : "What we searched for."}</h2>
      {pending ? <p className="muted">Waiting for discovery results.</p> : <>
        {!!stages?.length && <ol className="stack discovery-stages" aria-label="Discovery stages">
          {stages.map((stage) => {
            const { label, Icon } = statuses[stage.status];
            const elapsed = duration(stage.startedAt, stage.finishedAt);
            return <li key={stage.id} className="discovery-stage" data-status={stage.status}>
              <Icon size={23} aria-hidden="true" />
              <div>
                <h3>{labels[stage.id]}</h3>
                <p className="muted">{stage.detail}</p>
              </div>
              <span className="eyebrow stage-status">{label}{elapsed && ` · ${elapsed}`}</span>
            </li>;
          })}
        </ol>}
        {plan.tasks.length === 0
        ? <p className="muted">No search tasks were returned.</p>
        : <ol className="stack">
          {plan.tasks.map((task, index) => (
            <li key={task.id} className="search-task stack">
              <div className="row"><span className="eyebrow accent-text">{String(index + 1).padStart(2, "0")}</span><strong>{task.label}</strong></div>
              <p className="muted">{task.objective}</p>
              <ul className="stack">
                {task.queries.map((query, queryIndex) => (
                  <li key={queryIndex} className="row"><span className="tag">{query.strategy}</span> {query.text}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>}
      </>}
    </section>
  );
}
