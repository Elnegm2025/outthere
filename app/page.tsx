import { Suspense } from "react";
import { DiscoveryJourney } from "@/components/discovery/DiscoveryJourney";

async function ProjectJourney({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { project, view, search } = await searchParams;
  const projectId = typeof project === "string" ? project : null;
  return <DiscoveryJourney key={JSON.stringify([projectId, view, search])} resumeId={projectId} startOnOutcome={view === "outcome"}
    focusOnEntry={search === "1"} />;
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<main className="intent-landing">
      <div className="wrap page-section">
        <h1 className="page-heading">Discover</h1>
        <p role="status" className="muted">Loading discovery…</p>
      </div>
    </main>}>
      <ProjectJourney searchParams={searchParams} />
    </Suspense>
  );
}
