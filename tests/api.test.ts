// Calls the Next.js route handlers directly. OPS_QUEUE_DB_PATH=":memory:"
// (set in vitest.config.ts) keeps this off the real database file.
import { describe, expect, it } from "vitest";
import { GET as getRequests, POST as postRequest } from "@/app/api/requests/route";
import { GET as getAgents } from "@/app/api/agents/route";
import { POST as runAssignment } from "@/app/api/assignments/run/route";

function post(body: unknown, raw = false) {
  return postRequest(
    new Request("http://test/api/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: raw ? (body as string) : JSON.stringify(body),
    }),
  );
}

const valid = { title: "Checkout returns 500", priority: 1, skill: "api", effortPoints: 2 };

describe("POST /api/requests: valid input", () => {
  it("creates a request with a server-generated id and createdAt (201)", async () => {
    const before = Date.now();
    const res = await post({ ...valid, id: "HACK", createdAt: "1999-01-01T00:00:00Z" });
    expect(res.status).toBe(201);
    const { request } = await res.json();
    expect(request.id).toMatch(/^R\d+$/);
    expect(request.id).not.toBe("HACK");
    expect(Date.parse(request.createdAt)).toBeGreaterThanOrEqual(before - 1000);
    expect(request).toMatchObject({
      title: "Checkout returns 500",
      priority: 1,
      skill: "api",
      effortPoints: 2,
      status: "unassigned",
      assignedAgent: null,
    });
  });

  it("trims the title and accepts the 3 and 120 character boundaries", async () => {
    const r1 = await post({ ...valid, title: "  abc  " });
    expect(r1.status).toBe(201);
    expect((await r1.json()).request.title).toBe("abc");
    expect((await post({ ...valid, title: "x".repeat(120) })).status).toBe(201);
  });

  it("accepts effort 1 and 5 and every allowed priority and skill", async () => {
    for (const effortPoints of [1, 5]) {
      expect((await post({ ...valid, effortPoints })).status).toBe(201);
    }
    for (const priority of [1, 2, 3]) {
      expect((await post({ ...valid, priority })).status).toBe(201);
    }
    for (const skill of ["api", "ui", "data", "security"]) {
      expect((await post({ ...valid, skill })).status).toBe(201);
    }
  });
});

describe("POST /api/requests: malformed body (400)", () => {
  it.each([
    ["invalid JSON", "{ not json"],
    ["empty body", ""],
  ])("rejects %s", async (_name, raw) => {
    const res = await post(raw, true);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON/);
  });

  it.each([
    ["an array", [valid]],
    ["null", null],
    ["a string", "hello"],
    ["a number", 42],
  ])("rejects %s as the body", async (_name, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
  });
});

describe("POST /api/requests: invalid fields (422)", () => {
  it.each([
    ["title", { title: undefined }],
    ["title", { title: "ab" }],
    ["title", { title: "     " }],
    ["title", { title: "x".repeat(121) }],
    ["title", { title: 123 }],
    ["priority", { priority: 0 }],
    ["priority", { priority: 4 }],
    ["priority", { priority: "1" }],
    ["priority", { priority: 1.5 }],
    ["skill", { skill: "ops" }],
    ["skill", { skill: "API" }],
    ["skill", { skill: undefined }],
    ["effortPoints", { effortPoints: 0 }],
    ["effortPoints", { effortPoints: 6 }],
    ["effortPoints", { effortPoints: 2.5 }],
    ["effortPoints", { effortPoints: "3" }],
  ])("rejects bad %s: %j", async (field, override) => {
    const res = await post({ ...valid, ...override });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toBe("Validation failed.");
    expect(Object.keys(body.fieldErrors)).toEqual([field]);
  });

  it("reports every invalid field at once", async () => {
    const res = await post({});
    expect(res.status).toBe(422);
    expect(Object.keys((await res.json()).fieldErrors).sort()).toEqual(
      ["effortPoints", "priority", "skill", "title"],
    );
  });

  it("does not persist anything when validation fails", async () => {
    const count = async () => (await (await getRequests()).json()).requests.length;
    const before = await count();
    await post({ ...valid, priority: 9 });
    expect(await count()).toBe(before);
  });
});

describe("GET endpoints and assignment run", () => {
  it("GET /api/agents lists agents with capacity info", async () => {
    const { agents } = await (await getAgents()).json();
    expect(agents.map((a: { id: string }) => a.id)).toEqual(["A1", "A2", "A3"]);
    expect(agents[0]).toMatchObject({ name: "Anika", capacityPoints: 4, skills: ["api", "ui"] });
  });

  it("POST /api/assignments/run returns a summary, and GET shows agent details", async () => {
    const res = await runAssignment();
    expect(res.status).toBe(200);
    const summary = await res.json();
    expect(typeof summary.assignedCount).toBe("number");
    expect(summary.unassignedIds).toContain("R105");
    expect(summary.unassignedReasons.R105).toBe("no_matching_skill");

    const { requests } = await (await getRequests()).json();
    const r101 = requests.find((r: { id: string }) => r.id === "R101");
    expect(r101.assignedAgent).toEqual({ id: "A2", name: "Dev" });
    const r105 = requests.find((r: { id: string }) => r.id === "R105");
    expect(r105).toMatchObject({ status: "unassigned", unassignedReason: "no_matching_skill" });

    const again = await (await runAssignment()).json();
    expect(again.assignedCount).toBe(0);
    expect(again.changedCount).toBe(0);
  });
});
