# Ops Queue

Ops Queue is a request triage and assignment app built with Next.js (App Router), TypeScript and SQLite.

It seeds three agents and nine requests. Running assignment places requests on agents with deterministic rules. Requests that can't be placed stay visible with the reason.

## Setup, run, test

Requires Node.js 20 or later (tested on 22).

```bash
npm install          # install dependencies (better-sqlite3 ships prebuilt binaries)
npm run dev          # dev server at http://localhost:3000
npm run build        # production build
npm start            # serve the production build
npm test             # run the automated tests (Vitest)
npm run typecheck    # TypeScript check
```

The database file is `data/ops-queue.db`. It is created and seeded the first time the app touches it. Created requests and assignments persist across restarts.

- **Reset to the seed data:** stop the server and delete the `data/` folder.
- **Use a different file:** set `OPS_QUEUE_DB_PATH`. The tests set it to `:memory:`, so they never touch your data.

## API

All routes return JSON.

### `GET /api/agents`

```json
{ "agents": [ { "id": "A1", "name": "Anika", "skills": ["api","ui"], "capacityPoints": 4,
                "usedPoints": 4, "remainingPoints": 0 } ] }
```

### `GET /api/requests`

Returns every request in queue order, with assigned agent details and unassigned reasons.

```json
{ "requests": [
  { "id": "R101", "title": "Production API timeout", "priority": 1,
    "createdAt": "2026-11-10T09:00:00Z", "skill": "api", "effortPoints": 3,
    "status": "assigned", "assignedAgentId": "A2", "assignedAgent": { "id": "A2", "name": "Dev" },
    "unassignedReason": null, "unassignedReasonText": null },
  { "id": "R105", "status": "unassigned", "assignedAgent": null,
    "unassignedReason": "no_matching_skill",
    "unassignedReasonText": "No agent has the required skill", "...": "..." }
] }
```

`unassignedReason` is `null` for a request that no assignment run has evaluated yet.

### `POST /api/requests`

Body:

```json
{ "title": "Checkout returns 500", "priority": 1, "skill": "api", "effortPoints": 2 }
```

| Field | Rule |
|---|---|
| `title` | string, 3–120 characters after trimming |
| `priority` | JSON number: `1`, `2` or `3` (1 is highest) |
| `skill` | `"api"`, `"ui"`, `"data"` or `"security"` |
| `effortPoints` | JSON integer from 1 to 5 |

The server generates `id` (`R110`, `R111`, …) and `createdAt` (ISO-8601 UTC). Any `id` or `createdAt` in the body is ignored.

| Status | When | Body |
|---|---|---|
| `201` | created | `{ "request": { ... } }` |
| `400` | body is not valid JSON, or not a JSON object | `{ "error": "Request body must be valid JSON." }` |
| `422` | body is an object, but one or more fields are invalid | `{ "error": "Validation failed.", "fieldErrors": { "title": "...", "priority": "..." } }` |

### `POST /api/assignments/run`

Runs the assignment, persists it, and returns a summary.

```json
{
  "assignedCount": 6,
  "assignments": [ { "requestId": "R101", "agentId": "A2" }, "..." ],
  "unassignedIds": ["R105", "R106", "R108"],
  "unassignedReasons": {
    "R105": "no_matching_skill",
    "R106": "no_capacity",
    "R108": "no_capacity"
  },
  "changedCount": 9
}
```

- `assignedCount`: the number of requests this run newly assigned.
- `changedCount`: the number of rows this run wrote.
- On a rerun with nothing new, both are `0`.

## Design notes

### Data model

There are two SQLite tables, defined in `src/lib/db.ts`:

- **`agents`**: `id`, `name`, `skills` (a JSON array), `capacity_points`.
- **`requests`**: `id`, `title`, `priority`, `created_at`, `skill`, `effort_points`, `assigned_agent_id` (FK → agents, nullable), `unassigned_reason` (nullable).

CHECK constraints repeat the validation rules at the database level, and a request can't have both an agent and an unassigned reason.

Used capacity isn't stored. It is computed as the sum of effort of an agent's assigned requests, so it can't drift out of sync.

### Assignment algorithm

The planner is `planAssignments` in `src/lib/assignment.ts`, a pure function. `runAssignment` in `src/lib/repo.ts` runs it inside one `BEGIN IMMEDIATE` transaction.

1. Start each agent at full capacity, minus the effort of requests already assigned to it.
2. Sort the unassigned requests by **priority** (1 first), then **`createdAt`** (oldest first), then **id** (numeric-aware, so `R9` comes before `R10`).
3. For each request, the eligible agents are those that have the request's skill and enough remaining capacity for its effort.
   - **No agent has the skill:** the request stays unassigned with reason `no_matching_skill`.
   - **Agents have the skill but none has room:** the request stays unassigned with reason `no_capacity`.
   - **Otherwise:** pick the agent with the **most capacity remaining after assignment** (remaining capacity minus the request's effort). On a tie, pick the **lowest agent id**. Then deduct the effort.
4. Requests that can't be placed are skipped and don't block requests behind them.

These steps implement the brief's assignment rules as written, including the exact reason strings `no_matching_skill` and `no_capacity`.

**Idempotency:** existing assignments are never changed, and a row is only written when its value changes. Running assignment again with no new requests or capacity writes nothing, and the tests check this. A request created later is picked up by the next run.

With the seed data, one run gives:

| Request | Result |
|---|---|
| R101 | A2 |
| R103 | A3 |
| R102 | A1 |
| R107 | A1 |
| R104 | A2 |
| R109 | A2 (tie with A3 at 1 point left, broken by id) |
| R105 | `no_matching_skill` |
| R106 | `no_capacity` |
| R108 | `no_capacity` |

### Assumptions

- Request ids and agent ids are compared numeric-aware (`R9` before `R10`, `A2` before `A10`). For the seed's same-length ids this matches plain ascending order.
- A request whose reason was recorded by an earlier run is re-evaluated on each run. Its reason is only rewritten if it changes, so reruns without new requests leave the state identical.
- Capacity is a fixed budget per agent: assigned work is never completed or released, because the brief has no such flow.
- A request too large for any agent is skipped, and smaller lower-priority requests can still use the remaining capacity. This is greedy, not optimal packing.
- Generated ids continue the seed's `R<number>` scheme.
- The app is single-instance: one Node process owns the SQLite file.

### With more time

I'd add a **request lifecycle (resolve or close)** that releases capacity. Right now capacity only ever fills up, so later requests eventually all become `no_capacity`. Releasing capacity would make reruns useful over time while keeping the same deterministic planner.

## Project layout

```
src/lib/types.ts         shared types, constants, reason codes
src/lib/assignment.ts    pure deterministic planner
src/lib/validation.ts    request validation (shared by client and server)
src/lib/db.ts            SQLite connection, schema, first-run seed
src/lib/repo.ts          queries, createRequest, runAssignment (transactional)
src/lib/seed.json        seed agents and requests
src/app/api/...          route handlers
src/components/...       UI (queue table, filters, create form, run button)
tests/                   Vitest: planner, persistence/idempotency, API validation
```
