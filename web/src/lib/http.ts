// Small helpers shared by the API routes.
import { connection } from "next/server";
import { NotFound } from "./engine";
import { CORS_HEADERS } from "./cors";

export function ok(body: unknown, status = 200) {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

export function fail(message: string, status = 400, extra: object = {}) {
  return Response.json({ ok: false, error: message, ...extra }, { status, headers: CORS_HEADERS });
}

/** Run a route body and turn thrown errors into JSON responses. Always dynamic: never prerendered. */
export async function handle(fn: () => Promise<Response> | Response): Promise<Response> {
  await connection();
  try {
    return await fn();
  } catch (e) {
    if (e instanceof NotFound) return fail(e.message, 404);
    console.error(e);
    return fail((e as Error).message, 400);
  }
}

export async function body<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new Error("body must be JSON");
  }
}

export const token = (req: Request) => new URL(req.url).searchParams.get("t");
