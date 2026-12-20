import type { Agent, OpsRequest, Priority, Skill } from "@/lib/types";

export function agent(id: string, skills: string[], capacityPoints: number): Agent {
  return { id, name: id, skills, capacityPoints };
}

export function req(
  id: string,
  opts: {
    priority?: Priority;
    createdAt?: string;
    skill?: Skill;
    effort?: number;
    assignedAgentId?: string | null;
  } = {},
): OpsRequest {
  return {
    id,
    title: `Request ${id}`,
    priority: opts.priority ?? 2,
    createdAt: opts.createdAt ?? "2026-11-10T09:00:00Z",
    skill: opts.skill ?? "api",
    effortPoints: opts.effort ?? 1,
    assignedAgentId: opts.assignedAgentId ?? null,
    unassignedReason: null,
  };
}
