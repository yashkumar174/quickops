import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { createRequest, listRequests } from "@/lib/repo";
import { handle, jsonError } from "@/lib/http";
import { isPlainObject, validateCreateRequest } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/requests — all requests in queue order, with assigned agent
 * details and unassigned reasons. */
export function GET() {
  return handle(() => NextResponse.json({ requests: listRequests(getDb()) }));
}

/** POST /api/requests — create a request.
 * 400: body is not valid JSON, or not a JSON object.
 * 422: body is an object but one or more fields are invalid. */
export function POST(req: Request) {
  return handle(async () => {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonError(400, "Request body must be valid JSON.");
    }
    if (!isPlainObject(body)) {
      return jsonError(400, "Request body must be a JSON object.");
    }

    const result = validateCreateRequest(body);
    if (!result.ok) {
      return jsonError(422, "Validation failed.", { fieldErrors: result.errors });
    }

    const created = createRequest(getDb(), result.value);
    return NextResponse.json({ request: created }, { status: 201 });
  });
}
