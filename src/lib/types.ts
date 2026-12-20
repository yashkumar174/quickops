// Shared domain types and constants. This file has no Node imports so the
// client UI can use it too.

export const SKILLS = ["api", "ui", "data", "security"] as const;
export type Skill = (typeof SKILLS)[number];

export const PRIORITIES = [1, 2, 3] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LABELS: Record<Priority, string> = {
  1: "P1 · High",
  2: "P2 · Medium",
  3: "P3 · Low",
};

// Exact reason strings required by the assignment rules.
export const UNASSIGNED_REASONS = {
  NO_MATCHING_SKILL: "no_matching_skill",
  NO_CAPACITY: "no_capacity",
} as const;
export type UnassignedReason =
  (typeof UNASSIGNED_REASONS)[keyof typeof UNASSIGNED_REASONS];

export const UNASSIGNED_REASON_TEXT: Record<UnassignedReason, string> = {
  no_matching_skill: "No agent has the required skill",
  no_capacity:
    "Every agent with the required skill lacks enough remaining capacity",
};

export interface Agent {
  id: string;
  name: string;
  skills: string[];
  capacityPoints: number;
}

export interface AgentView extends Agent {
  usedPoints: number;
  remainingPoints: number;
}

export interface OpsRequest {
  id: string;
  title: string;
  priority: Priority;
  createdAt: string;
  skill: Skill;
  effortPoints: number;
  assignedAgentId: string | null;
  /** null when assigned, or when no assignment run has evaluated it yet. */
  unassignedReason: UnassignedReason | null;
}

export type AssignmentStatus = "assigned" | "unassigned";

export interface RequestView extends OpsRequest {
  status: AssignmentStatus;
  assignedAgent: { id: string; name: string } | null;
  unassignedReasonText: string | null;
}

export interface AssignmentSummary {
  /** Requests newly assigned by this run (0 on an idempotent rerun). */
  assignedCount: number;
  assignments: { requestId: string; agentId: string }[];
  /** Every request still unassigned after this run, in queue order. */
  unassignedIds: string[];
  unassignedReasons: Record<string, UnassignedReason>;
  /** Rows written by this run (0 on an idempotent rerun). */
  changedCount: number;
}
