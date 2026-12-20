import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runAssignment } from "@/lib/repo";
import { handle } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/assignments/run — run the deterministic assignment, persist it,
 * and return { assignedCount, unassignedIds, unassignedReasons, ... }. */
export function POST() {
  return handle(() => NextResponse.json(runAssignment(getDb())));
}
