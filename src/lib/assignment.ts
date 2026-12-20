// Pure, deterministic assignment planner. No I/O: it takes a snapshot of
// agents and requests and returns one decision per unassigned request.
import {
  UNASSIGNED_REASONS,
  type Agent,
  type OpsRequest,
  type UnassignedReason,
} from "./types";

export interface AssignmentDecision {
  requestId: string;
  agentId: string | null;
  reason: UnassignedReason | null;
}

/** Compares ids like "R9" < "R10" < "R101" (numeric-aware). */
export function compareIds(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true });
}

/** Queue order: priority (1 first), then oldest createdAt, then id. */
export function compareRequests(a: OpsRequest, b: OpsRequest): number {
  return (
    a.priority - b.priority ||
    Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
    compareIds(a.id, b.id)
  );
}

/**
 * Plans assignments for every request that has no agent yet.
 *
 * - Existing assignments are never changed; their effort counts against the
 *   agent's capacity.
 * - Requests are handled in queue order (see compareRequests).
 * - An agent is eligible if it has the request's skill and its remaining
 *   capacity is at least the request's effort.
 * - Among eligible agents, the one with the most capacity remaining after
 *   assignment wins; ties go to the lowest agent id.
 * - A request that cannot be assigned is skipped (it does not block requests
 *   behind it) and gets a reason: "no_matching_skill" if no agent has the
 *   skill, otherwise "no_capacity".
 */
export function planAssignments(
  agents: Agent[],
  requests: OpsRequest[],
): AssignmentDecision[] {
  const remaining = new Map(agents.map((a) => [a.id, a.capacityPoints]));

  for (const r of requests) {
    if (r.assignedAgentId && remaining.has(r.assignedAgentId)) {
      remaining.set(
        r.assignedAgentId,
        remaining.get(r.assignedAgentId)! - r.effortPoints,
      );
    }
  }

  const pending = requests
    .filter((r) => !r.assignedAgentId)
    .sort(compareRequests);

  const decisions: AssignmentDecision[] = [];
  for (const r of pending) {
    const skilled = agents.filter((a) => a.skills.includes(r.skill));
    if (skilled.length === 0) {
      decisions.push({
        requestId: r.id,
        agentId: null,
        reason: UNASSIGNED_REASONS.NO_MATCHING_SKILL,
      });
      continue;
    }

    const eligible = skilled.filter(
      (a) => remaining.get(a.id)! >= r.effortPoints,
    );
    if (eligible.length === 0) {
      decisions.push({
        requestId: r.id,
        agentId: null,
        reason: UNASSIGNED_REASONS.NO_CAPACITY,
      });
      continue;
    }

    const after = (a: Agent) => remaining.get(a.id)! - r.effortPoints;
    eligible.sort((a, b) => after(b) - after(a) || compareIds(a.id, b.id));
    const chosen = eligible[0];
    remaining.set(chosen.id, after(chosen));
    decisions.push({ requestId: r.id, agentId: chosen.id, reason: null });
  }

  return decisions;
}
