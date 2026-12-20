import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { listAgents } from "@/lib/repo";
import { handle } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/agents — all agents with used and remaining capacity. */
export function GET() {
  return handle(() => NextResponse.json({ agents: listAgents(getDb()) }));
}
