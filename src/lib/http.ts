import { NextResponse } from "next/server";

export function jsonError(status: number, error: string, extra?: object) {
  return NextResponse.json({ error, ...extra }, { status });
}

/** Wraps a handler so unexpected failures return a JSON 500. */
export async function handle(fn: () => Response | Promise<Response>) {
  try {
    return await fn();
  } catch (err) {
    console.error(err);
    return jsonError(500, "Internal server error");
  }
}
