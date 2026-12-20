import type { OpsRequest } from "@/lib/types";

/** Human-readable explanation of why a request is unassigned. */
export function describeReason(r: OpsRequest): string | null {
  switch (r.unassignedReason) {
    case "no_matching_skill":
      return `No agent has the “${r.skill}” skill`;
    case "no_capacity":
      return `Not enough capacity: needs ${r.effortPoints} pt${r.effortPoints === 1 ? "" : "s"}, no “${r.skill}” agent has that many left`;
    default:
      return null;
  }
}
