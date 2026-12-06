// Jocelyn's video session may run on a different origin while we build, so the
// session API allows cross-origin calls.
export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function json(body: unknown, init: ResponseInit = {}) {
  return Response.json(body, { ...init, headers: { ...CORS_HEADERS, ...init.headers } });
}

export function preflight() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
