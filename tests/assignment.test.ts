import { describe, expect, it } from "vitest";
import { planAssignments } from "@/lib/assignment";
import { agent, req } from "./helpers";

describe("planAssignments: skill mismatch", () => {
  it("leaves a request unassigned with no_matching_skill when no agent has the skill", () => {
    const decisions = planAssignments(
      [agent("A1", ["api", "ui"], 10), agent("A2", ["data"], 10)],
      [req("R1", { skill: "security", effort: 1 })],
    );
    expect(decisions).toEqual([
      { requestId: "R1", agentId: null, reason: "no_matching_skill" },
    ]);
  });

  it("never assigns to an agent without the skill, even with spare capacity", () => {
    const [d] = planAssignments(
      [agent("A1", ["ui"], 99), agent("A2", ["api"], 1)],
      [req("R1", { skill: "api", effort: 1 })],
    );
    expect(d.agentId).toBe("A2");
  });
});

describe("planAssignments: insufficient capacity", () => {
  it("uses no_capacity when skilled agents exist but none has room", () => {
    const decisions = planAssignments(
      [agent("A1", ["api"], 2), agent("A2", ["api"], 1)],
      [req("R1", { skill: "api", effort: 3 })],
    );
    expect(decisions[0]).toEqual({
      requestId: "R1",
      agentId: null,
      reason: "no_capacity",
    });
  });

  it("counts capacity consumed earlier in the same run", () => {
    const decisions = planAssignments(
      [agent("A1", ["api"], 3)],
      [
        req("R1", { priority: 1, effort: 2 }),
        req("R2", { priority: 2, effort: 2 }),
      ],
    );
    expect(decisions.map((d) => [d.requestId, d.agentId, d.reason])).toEqual([
      ["R1", "A1", null],
      ["R2", null, "no_capacity"],
    ]);
  });

  it("counts capacity used by requests assigned in earlier runs", () => {
    const decisions = planAssignments(
      [agent("A1", ["api"], 3)],
      [req("R1", { effort: 3, assignedAgentId: "A1" }), req("R2", { effort: 1 })],
    );
    expect(decisions).toEqual([
      { requestId: "R2", agentId: null, reason: "no_capacity" },
    ]);
  });

  it("assigns an exact fit (remaining capacity == effort)", () => {
    const [d] = planAssignments([agent("A1", ["api"], 3)], [req("R1", { effort: 3 })]);
    expect(d.agentId).toBe("A1");
  });

  it("skips a request that does not fit and still assigns smaller ones behind it", () => {
    const decisions = planAssignments(
      [agent("A1", ["api"], 2)],
      [req("R1", { priority: 1, effort: 3 }), req("R2", { priority: 3, effort: 2 })],
    );
    expect(decisions.map((d) => d.agentId)).toEqual([null, "A1"]);
  });
});

describe("planAssignments: tie-breaking", () => {
  it("processes higher priority (lower number) first, regardless of age", () => {
    const decisions = planAssignments(
      [agent("A1", ["api"], 1)],
      [
        req("R1", { priority: 2, createdAt: "2026-11-10T08:00:00Z" }),
        req("R2", { priority: 1, createdAt: "2026-11-10T12:00:00Z" }),
      ],
    );
    expect(decisions.find((d) => d.agentId)?.requestId).toBe("R2");
  });

  it("breaks a priority tie by earliest createdAt", () => {
    const decisions = planAssignments(
      [agent("A1", ["api"], 1)],
      [
        req("R1", { createdAt: "2026-11-10T10:00:00Z" }),
        req("R2", { createdAt: "2026-11-10T09:00:00Z" }),
      ],
    );
    expect(decisions.map((d) => d.requestId)).toEqual(["R2", "R1"]);
    expect(decisions[0].agentId).toBe("A1");
  });

  it("breaks a priority + createdAt tie by request id (numeric-aware)", () => {
    const decisions = planAssignments(
      [agent("A1", ["api"], 1)],
      [req("R10"), req("R9")],
    );
    expect(decisions.map((d) => [d.requestId, d.agentId])).toEqual([
      ["R9", "A1"],
      ["R10", null],
    ]);
  });

  it("prefers the eligible agent with the most capacity remaining after assignment", () => {
    const [d] = planAssignments(
      [agent("A1", ["api"], 3), agent("A2", ["api"], 5)],
      [req("R1", { effort: 1 })],
    );
    expect(d.agentId).toBe("A2");
  });

  it("breaks an agent capacity tie by lowest agent id", () => {
    const [d] = planAssignments(
      [agent("A3", ["api"], 4), agent("A1", ["api"], 4), agent("A2", ["api"], 4)],
      [req("R1")],
    );
    expect(d.agentId).toBe("A1");
  });

  it("is deterministic regardless of input order", () => {
    const agents = [agent("A1", ["api"], 2), agent("A2", ["api"], 2)];
    const requests = [req("R1"), req("R2"), req("R3"), req("R4"), req("R5")];
    const a = planAssignments(agents, requests);
    const b = planAssignments([...agents].reverse(), [...requests].reverse());
    expect(b).toEqual(a);
  });
});
