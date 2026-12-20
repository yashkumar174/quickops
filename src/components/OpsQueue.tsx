"use client";

import { useMemo, useState } from "react";
import type {
  AgentView,
  AssignmentSummary,
  Priority,
  RequestView,
} from "@/lib/types";
import { PRIORITY_LABELS } from "@/lib/types";
import RequestTable from "./RequestTable";
import CreateRequestForm from "./CreateRequestForm";
import { describeReason } from "./describe";

type StatusFilter = "all" | "assigned" | "unassigned";
type PriorityFilter = "all" | `${Priority}`;

type RunState =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "success"; summary: AssignmentSummary }
  | { kind: "error"; message: string };

interface Props {
  initialAgents: AgentView[];
  initialRequests: RequestView[];
}

export default function OpsQueue({ initialAgents, initialRequests }: Props) {
  const [agents, setAgents] = useState(initialAgents);
  const [requests, setRequests] = useState(initialRequests);
  const [priority, setPriority] = useState<PriorityFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [run, setRun] = useState<RunState>({ kind: "idle" });
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const byPriority = useMemo(
    () =>
      priority === "all"
        ? requests
        : requests.filter((r) => String(r.priority) === priority),
    [requests, priority],
  );
  const counts = useMemo(
    () => ({
      all: byPriority.length,
      assigned: byPriority.filter((r) => r.status === "assigned").length,
      unassigned: byPriority.filter((r) => r.status === "unassigned").length,
    }),
    [byPriority],
  );
  const visible = useMemo(
    () =>
      status === "all" ? byPriority : byPriority.filter((r) => r.status === status),
    [byPriority, status],
  );

  async function refresh() {
    const [a, r] = await Promise.all([
      fetch("/api/agents", { cache: "no-store" }),
      fetch("/api/requests", { cache: "no-store" }),
    ]);
    if (!a.ok || !r.ok) throw new Error("Could not reload the queue.");
    setAgents((await a.json()).agents);
    setRequests((await r.json()).requests);
  }

  async function runAssignment() {
    setRun({ kind: "running" });
    try {
      const res = await fetch("/api/assignments/run", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error ?? `Assignment failed (HTTP ${res.status}).`);
      }
      await refresh();
      setRun({ kind: "success", summary: data as AssignmentSummary });
    } catch (err) {
      setRun({
        kind: "error",
        message:
          err instanceof Error && err.message !== "Failed to fetch"
            ? err.message
            : "Could not reach the server. Check that it is running and try again.",
      });
    }
  }

  async function handleCreated(created: RequestView) {
    setHighlightId(created.id);
    setPriority("all");
    setStatus("all");
    await refresh().catch(() => setRequests((rs) => [...rs, created]));
  }

  const byId = new Map(requests.map((r) => [r.id, r]));

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Ops Queue</h1>
          <p className="subtle">
            {requests.length} requests · {agents.length} agents
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={runAssignment}
          disabled={run.kind === "running"}
          aria-busy={run.kind === "running"}
        >
          {run.kind === "running" && <span className="spinner" aria-hidden />}
          {run.kind === "running" ? "Running…" : "Run assignment"}
        </button>
      </header>

      <div aria-live="polite">
        {run.kind === "success" && (
          <section className="banner banner-success">
            <div className="banner-head">
              <strong>
                {run.summary.assignedCount > 0
                  ? `Assigned ${run.summary.assignedCount} request${run.summary.assignedCount === 1 ? "" : "s"}.`
                  : "No new assignments. The queue was already up to date."}
              </strong>
              <button
                type="button"
                className="btn-link"
                onClick={() => setRun({ kind: "idle" })}
              >
                Dismiss
              </button>
            </div>
            {run.summary.unassignedIds.length > 0 ? (
              <>
                <p>
                  {run.summary.unassignedIds.length} remain
                  {run.summary.unassignedIds.length === 1 ? "s" : ""} unassigned:
                </p>
                <ul className="reason-list">
                  {run.summary.unassignedIds.map((id) => {
                    const r = byId.get(id);
                    return (
                      <li key={id}>
                        <span className="mono">{id}</span>{" "}
                        {r?.title ?? ""} — {r ? describeReason(r) : run.summary.unassignedReasons[id]}
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <p>Every request is assigned.</p>
            )}
          </section>
        )}
        {run.kind === "error" && (
          <section className="banner banner-error" role="alert">
            <div className="banner-head">
              <strong>Assignment did not run.</strong>
              <button
                type="button"
                className="btn-link"
                onClick={() => setRun({ kind: "idle" })}
              >
                Dismiss
              </button>
            </div>
            <p>{run.message}</p>
          </section>
        )}
      </div>

      <section className="agents" aria-label="Agents">
        {agents.map((a) => (
          <div key={a.id} className="agent">
            <div className="agent-top">
              <span className="agent-name">{a.name}</span>
              <span className="mono subtle">{a.id}</span>
            </div>
            <div className="chips">
              {a.skills.map((s) => (
                <span key={s} className="chip">
                  {s}
                </span>
              ))}
            </div>
            <div
              className="meter"
              role="meter"
              aria-label={`${a.name} capacity used`}
              aria-valuemin={0}
              aria-valuemax={a.capacityPoints}
              aria-valuenow={a.usedPoints}
            >
              <span
                style={{
                  width: `${a.capacityPoints ? Math.min(100, (a.usedPoints / a.capacityPoints) * 100) : 0}%`,
                }}
              />
            </div>
            <span className="subtle small">
              {a.usedPoints} of {a.capacityPoints} pts used · {a.remainingPoints} left
            </span>
          </div>
        ))}
      </section>

      <div className="layout">
        <section className="card queue" aria-labelledby="queue-heading">
          <div className="queue-head">
            <h2 id="queue-heading">Request queue</h2>
            <div className="filters">
              <label className="field-inline">
                <span>Priority</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PriorityFilter)}
                >
                  <option value="all">All priorities</option>
                  {([1, 2, 3] as const).map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </label>
              <div className="segmented" role="group" aria-label="Assignment status">
                {(["all", "assigned", "unassigned"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={status === s}
                    onClick={() => setStatus(s)}
                  >
                    {s[0].toUpperCase() + s.slice(1)}{" "}
                    <span className="count">{counts[s]}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {visible.length > 0 ? (
            <RequestTable requests={visible} highlightId={highlightId} />
          ) : (
            <div className="empty">
              <p>No requests match these filters.</p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setPriority("all");
                  setStatus("all");
                }}
              >
                Clear filters
              </button>
            </div>
          )}
        </section>

        <aside className="card form-card" aria-labelledby="create-heading">
          <h2 id="create-heading">Create request</h2>
          <CreateRequestForm onCreated={handleCreated} />
        </aside>
      </div>
    </div>
  );
}
