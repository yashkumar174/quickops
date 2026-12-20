import OpsQueue from "@/components/OpsQueue";
import { getDb } from "@/lib/db";
import { listAgents, listRequests } from "@/lib/repo";

export const dynamic = "force-dynamic";

// Server component: reads the initial state straight from SQLite so the page
// renders with data; the client component refetches from the API after changes.
export default function Page() {
  const db = getDb();
  return (
    <OpsQueue initialAgents={listAgents(db)} initialRequests={listRequests(db)} />
  );
}
