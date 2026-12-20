import type { RequestView } from "@/lib/types";
import { describeReason } from "./describe";

const PRIORITY_SHORT = { 1: "P1 High", 2: "P2 Medium", 3: "P3 Low" } as const;

export default function RequestTable({
  requests,
  highlightId,
}: {
  requests: RequestView[];
  highlightId: string | null;
}) {
  return (
    <table className="queue-table">
      <thead>
        <tr>
          <th scope="col">Request</th>
          <th scope="col">Priority</th>
          <th scope="col">Skill</th>
          <th scope="col" className="num">Effort</th>
          <th scope="col">Assignment</th>
        </tr>
      </thead>
      <tbody>
        {requests.map((r) => (
          <tr key={r.id} className={r.id === highlightId ? "is-new" : undefined}>
            <td data-label="Request" className="cell-title">
              <div className="title-wrap">
                <span className="mono subtle">{r.id}</span>
                <span className="title">{r.title}</span>
              </div>
            </td>
            <td data-label="Priority">
              <span className={`prio prio-${r.priority}`}>
                {PRIORITY_SHORT[r.priority]}
              </span>
            </td>
            <td data-label="Skill">
              <span className="chip">{r.skill}</span>
            </td>
            <td data-label="Effort" className="num">
              {r.effortPoints} pt{r.effortPoints === 1 ? "" : "s"}
            </td>
            <td data-label="Assignment">
              {r.assignedAgent ? (
                <span className="assigned">
                  <span className="dot dot-ok" aria-hidden />
                  {r.assignedAgent.name}{" "}
                  <span className="mono subtle">{r.assignedAgent.id}</span>
                </span>
              ) : r.unassignedReason ? (
                <span className="unassigned">
                  <span className="dot dot-bad" aria-hidden />
                  <span>
                    Unassigned
                    <span className="reason">{describeReason(r)}</span>
                  </span>
                </span>
              ) : (
                <span className="pending">
                  <span className="dot" aria-hidden />
                  Awaiting assignment run
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
