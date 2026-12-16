import { Suspense } from "react";
import { DiscoveryJourney } from "@/components/discovery/DiscoveryJourney";

async function ProjectJourney({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { project, view } = await searchParams;
  const projectId = typeof project === "string" ? project : null;
  return <DiscoveryJourney key={JSON.stringify([projectId, view])} resumeId={projectId} startOnOutcome={view === "outcome"} />;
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
