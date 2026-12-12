import { CircleNotch, ListMagnifyingGlass } from "@phosphor-icons/react";
import type { DiscoveryPlan, DiscoveryStage } from "@/lib/contracts";

const stageLabels = { understanding: "Understanding", discovering: "Discovering", perspectives: "Perspectives", curating: "Curating" };
const statusLabels = { done: "Done", skipped: "Skipped", failed: "Failed" };

export function DiscoveryProgress({ plan, pending, stages }: { plan: DiscoveryPlan; pending: boolean; stages?: DiscoveryStage[] }) {
  return (
    <section className="panel stack" aria-busy={pending} aria-labelledby="progress-heading">
      <div className="row accent-text">
        {pending ? <CircleNotch size={21} className="spinner" /> : <ListMagnifyingGlass size={21} />}
        <p className="eyebrow" role="status">{pending ? "Discovery in progress" : "Discovery plan"}</p>
      </div>
      <h2 id="progress-heading" className="section-heading">{pending ? "Looking for real perspectives." : "Planned searches"}</h2>
      {!!stages?.length && <ol className="stack" aria-label="Discovery stages">
        {stages.map(({ id, status, detail }) => <li key={id}>
          <strong>{stageLabels[id]}: {statusLabels[status]}</strong>
          <p className="muted">{detail}</p>
        </li>)}
      </ol>}
      {plan.tasks.length === 0
        ? <p className="muted">{pending ? "Preparing the searches." : "No search tasks were returned."}</p>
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
    </section>
  );
}
