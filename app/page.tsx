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
      <div className="wrap intent-hero">
        <p className="eyebrow hero-kicker">The social discovery studio</p>
        <h1>What are you in the <em>mood for?</em></h1>
        <p role="status" className="muted">Loading discovery…</p>
      </div>
    </main>}>
      <ProjectJourney searchParams={searchParams} />
    </Suspense>
  );
}
