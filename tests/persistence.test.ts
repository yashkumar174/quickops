import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "@/lib/db";
import { createRequest, listAgents, listRequests, runAssignment } from "@/lib/repo";

let db: DB;

beforeEach(() => {
  db = openDb(":memory:");
});

function snapshot() {
  return db.prepare("SELECT * FROM requests ORDER BY id").all();
}

describe("seeding", () => {
  it("seeds 3 agents and 9 unassigned requests on first open", () => {
    expect(listAgents(db).map((a) => a.id)).toEqual(["A1", "A2", "A3"]);
    const requests = listRequests(db);
    expect(requests).toHaveLength(9);
    expect(requests.every((r) => r.assignedAgentId === null)).toBe(true);
    expect(requests.every((r) => r.unassignedReason === null)).toBe(true);
  });
});

describe("runAssignment on the seed data", () => {
  it("produces the expected assignments and reasons", () => {
    const summary = runAssignment(db);

    expect(summary.assignedCount).toBe(6);
    expect(summary.assignments).toEqual([
      { requestId: "R101", agentId: "A2" },
      { requestId: "R103", agentId: "A3" },
      { requestId: "R102", agentId: "A1" },
      { requestId: "R107", agentId: "A1" },
      { requestId: "R104", agentId: "A2" },
      // A2 and A3 both have 1 point left: tie goes to the lower id.
      { requestId: "R109", agentId: "A2" },
    ]);
    expect(summary.unassignedIds).toEqual(["R105", "R106", "R108"]);
    expect(summary.unassignedReasons).toEqual({
      R105: "no_matching_skill",
      R106: "no_capacity",
      R108: "no_capacity",
    });

    // Persisted, and no agent is over capacity.
    const persisted = listRequests(db);
    expect(persisted.find((r) => r.id === "R105")?.unassignedReasonText).toMatch(/skill/);
    for (const a of listAgents(db)) {
      expect(a.usedPoints).toBeLessThanOrEqual(a.capacityPoints);
    }
  });
});

describe("runAssignment idempotency", () => {
  it("a second run makes no changes and reports the same unassigned set", () => {
    const first = runAssignment(db);
    const afterFirst = snapshot();

    const second = runAssignment(db);

    expect(snapshot()).toEqual(afterFirst);
    expect(second.assignedCount).toBe(0);
    expect(second.assignments).toEqual([]);
    expect(second.changedCount).toBe(0);
    expect(second.unassignedIds).toEqual(first.unassignedIds);
    expect(second.unassignedReasons).toEqual(first.unassignedReasons);
  });

  it("many reruns never create duplicate or extra assignments", () => {
    runAssignment(db);
    const afterFirst = snapshot();
    for (let i = 0; i < 5; i++) runAssignment(db);
    expect(snapshot()).toEqual(afterFirst);
  });

  it("a rerun after a new request keeps old assignments and only writes the new request", () => {
    runAssignment(db);
    const before = listRequests(db).filter((r) => r.assignedAgentId);

    // After the seed run the ui agents have A1: 0 and A3: 1 point left,
    // so a 2-point ui request cannot fit.
    const created = createRequest(db, {
      title: "New UI tweak",
      priority: 1,
      skill: "ui",
      effortPoints: 2,
    });
    const summary = runAssignment(db);

    const after = listRequests(db);
    for (const r of before) {
      expect(after.find((x) => x.id === r.id)?.assignedAgentId).toBe(r.assignedAgentId);
    }
    expect(summary.assignedCount).toBe(0);
    expect(summary.unassignedReasons[created.id]).toBe("no_capacity");
    expect(summary.changedCount).toBe(1); // only the new request's reason was written
  });
});

describe("createRequest", () => {
  it("generates sequential ids and a server timestamp", () => {
    const now = new Date("2026-12-20T12:00:00.000Z");
    const a = createRequest(db, { title: "One", priority: 2, skill: "api", effortPoints: 1 }, now);
    const b = createRequest(db, { title: "Two", priority: 2, skill: "api", effortPoints: 1 }, now);
    expect(a.id).toBe("R110");
    expect(b.id).toBe("R111");
    expect(a.createdAt).toBe("2026-12-20T12:00:00.000Z");
    expect(a.status).toBe("unassigned");
  });
});
