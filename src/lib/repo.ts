// Data access and the persisted assignment run. Server-only.
import type { DB } from "./db";
import { compareIds, compareRequests, planAssignments } from "./assignment";
import type { CreateRequestInput } from "./validation";
import {
  UNASSIGNED_REASON_TEXT,
  type Agent,
  type AgentView,
  type AssignmentSummary,
  type OpsRequest,
  type Priority,
  type RequestView,
  type Skill,
  type UnassignedReason,
} from "./types";

interface AgentRow {
  id: string;
  name: string;
  skills: string;
  capacity_points: number;
}

interface RequestRow {
  id: string;
  title: string;
  priority: number;
  created_at: string;
  skill: string;
  effort_points: number;
  assigned_agent_id: string | null;
  unassigned_reason: string | null;
}

function toAgent(row: AgentRow): Agent {
  return {
    id: row.id,
    name: row.name,
    skills: JSON.parse(row.skills) as string[],
    capacityPoints: row.capacity_points,
  };
}

function toRequest(row: RequestRow): OpsRequest {
  return {
    id: row.id,
    title: row.title,
    priority: row.priority as Priority,
    createdAt: row.created_at,
    skill: row.skill as Skill,
    effortPoints: row.effort_points,
    assignedAgentId: row.assigned_agent_id,
    unassignedReason: row.unassigned_reason as UnassignedReason | null,
  };
}

function loadAgents(db: DB): Agent[] {
  return (db.prepare("SELECT * FROM agents").all() as AgentRow[])
    .map(toAgent)
    .sort((a, b) => compareIds(a.id, b.id));
}

function loadRequests(db: DB): OpsRequest[] {
  return (db.prepare("SELECT * FROM requests").all() as RequestRow[]).map(
    toRequest,
  );
}

export function listAgents(db: DB): AgentView[] {
  const agents = loadAgents(db);
  const used = new Map<string, number>();
  for (const r of loadRequests(db)) {
    if (r.assignedAgentId) {
      used.set(
        r.assignedAgentId,
        (used.get(r.assignedAgentId) ?? 0) + r.effortPoints,
      );
    }
  }
  return agents.map((a) => {
    const usedPoints = used.get(a.id) ?? 0;
    return { ...a, usedPoints, remainingPoints: a.capacityPoints - usedPoints };
  });
}

/** All requests in queue order, with assigned agent details and reasons. */
export function listRequests(db: DB): RequestView[] {
  const agentsById = new Map(loadAgents(db).map((a) => [a.id, a]));
  return loadRequests(db)
    .sort(compareRequests)
    .map((r) => {
      const agent = r.assignedAgentId
        ? agentsById.get(r.assignedAgentId)
        : undefined;
      return {
        ...r,
        status: r.assignedAgentId ? "assigned" : "unassigned",
        assignedAgent: agent ? { id: agent.id, name: agent.name } : null,
        unassignedReasonText: r.unassignedReason
          ? UNASSIGNED_REASON_TEXT[r.unassignedReason]
          : null,
      };
    });
}

export function getRequest(db: DB, id: string): RequestView | undefined {
  return listRequests(db).find((r) => r.id === id);
}

/** Creates a request with a server-generated id (R<n+1>) and createdAt. */
export function createRequest(
  db: DB,
  input: CreateRequestInput,
  now: Date = new Date(),
): RequestView {
  const id = db
    .transaction(() => {
      const { maxN } = db
        .prepare(
          `SELECT MAX(CAST(SUBSTR(id, 2) AS INTEGER)) AS maxN
           FROM requests WHERE id GLOB 'R[0-9]*'`,
        )
        .get() as { maxN: number | null };
      const newId = `R${(maxN ?? 100) + 1}`;
      db.prepare(
        `INSERT INTO requests (id, title, priority, created_at, skill, effort_points)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        newId,
        input.title,
        input.priority,
        now.toISOString(),
        input.skill,
        input.effortPoints,
      );
      return newId;
    })
    .immediate();
  return getRequest(db, id)!;
}

/**
 * Runs the deterministic assignment and persists the result in one
 * transaction. Already-assigned requests are never touched, and rows are only
 * written when a value actually changes, so a rerun with nothing new to do
 * writes nothing.
 */
export function runAssignment(db: DB): AssignmentSummary {
  const setAgent = db.prepare(
    `UPDATE requests SET assigned_agent_id = ?, unassigned_reason = NULL
     WHERE id = ? AND assigned_agent_id IS NULL`,
  );
  const setReason = db.prepare(
    "UPDATE requests SET unassigned_reason = ? WHERE id = ? AND assigned_agent_id IS NULL",
  );

  return db
    .transaction((): AssignmentSummary => {
      const requests = loadRequests(db);
      const byId = new Map(requests.map((r) => [r.id, r]));
      const decisions = planAssignments(loadAgents(db), requests);

      const summary: AssignmentSummary = {
        assignedCount: 0,
        assignments: [],
        unassignedIds: [],
        unassignedReasons: {},
        changedCount: 0,
      };

      for (const d of decisions) {
        if (d.agentId) {
          summary.changedCount += setAgent.run(d.agentId, d.requestId).changes;
          summary.assignedCount += 1;
          summary.assignments.push({ requestId: d.requestId, agentId: d.agentId });
        } else {
          const reason = d.reason!;
          if (byId.get(d.requestId)!.unassignedReason !== reason) {
            summary.changedCount += setReason.run(reason, d.requestId).changes;
          }
          summary.unassignedIds.push(d.requestId);
          summary.unassignedReasons[d.requestId] = reason;
        }
      }
      return summary;
    })
    .immediate();
}
