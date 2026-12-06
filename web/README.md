# Web app

The knee PT trial app from [`SPEC.md`](../SPEC.md): provider app, member portal, outreach voice agent and the shared API. Next.js 16 (App Router), TypeScript, Tailwind.

## Run it

```bash
cd web
npm install
cp .env.example .env.local   # then fill in the keys
npm run dev                  # http://localhost:3000
```

## HTTPS for phones and webhooks

Phones only allow camera access on HTTPS pages, and voice webhooks need a public URL. Run a tunnel in a second terminal:

```bash
cloudflared tunnel --url http://localhost:3000
```

It prints a `https://….trycloudflare.com` URL. Put it in `APP_URL` in `.env.local` and share it with Jocelyn. The URL changes every time the tunnel restarts.

## Data

The app keeps its data in `web/data/db.json` (not committed). If the file is missing, it is created with 12 made-up patients, one for each state the demo needs (on track, missed sessions, rising pain, red flag, finished and improving, finished and not improving, low adherence, draft).

```bash
npm run seed   # rebuild the data file; prints every member's portal link
npm test       # rules engine tests
npm run typecheck   # works on a fresh clone (generates the route types first)
```

On a running server, `POST /api/demo/reset` does the same as `npm run seed`, and `POST /api/demo/advance?days=N` moves the demo clock forward: made-up patients do or skip their sessions, a member enrolled live does nothing (so they miss sessions), and the rules run.

## Video session

The patient's session page is `/session/{session_id}?t={access_token}`. To open one from the made-up data:

```bash
npm run seed                                   # prints every member's portal link, /m/<token>
npm run dev
curl -s "localhost:3000/api/me?t=<token>"      # today_session.link is the page to open
```

Open `http://localhost:3000/session/<id>?t=<token>`. `GET /api/demo/state` also lists the portal links on a running server.

A browser walk-through runs against the dev server with a video file standing in for the camera, and writes screenshots to `scripts/session-check/out/`:

```bash
npx tsx scripts/session-check/run.ts <clip.mjpeg|clip.y4m>
```

## API

All routes and their callers are listed in SPEC section 7.3. The video session needs only:

| Method and path | What it does |
|---|---|
| `GET /api/sessions/{id}?t={token}` | The session to run (SPEC 7.2) |
| `POST /api/sessions/{id}/results?t={token}` | Save results (`SessionResults` in `src/lib/types.ts`); returns `{ "ok": true }` or `{ "ok": false, "errors": [...] }` |
| `GET /api/sessions/{id}/results?t={token}` | Testing only: what was saved |

The token is the member's `access_token`. To get a real session id and token: `GET /api/demo/state` lists every member's portal link (`/m/{token}`), and `GET /api/me?t={token}` returns today's session with its link. Cross-origin calls are allowed.

The provider app is at `/provider`. To build it without the backend, set `NEXT_PUBLIC_USE_MOCKS=1` in `.env.local`: it then uses the made-up data in `src/app/provider/_lib/mocks.ts`.

The member portal is at `/m/{token}` (`GET /api/demo/state` lists every member's link). `NEXT_PUBLIC_PORTAL_MOCK=1` does the same for it, with `src/app/m/_lib/mock.ts`.

The provider app has an agent panel at the right: an ElevenLabs agent that operates the page for you (typed chat, or voice with the microphone button), with its own pointer. It needs `ELEVENLABS_API_KEY`, and the agent must exist in the ElevenLabs account: run `npm run ui-agent` once, and again after changing its prompt or tools in `src/lib/ui-agent/agent.ts`. Its tools (`src/lib/ui-agent/tools.ts`) are generic: they read and act on whatever page is open, so new pages need no agent code.

Claude writes care plans when `ANTHROPIC_API_KEY` is set (or after `ant auth login`). Without it, or if Claude is slow, a default plan is used, so enrolling always works.

## Layout

- `src/lib/types.ts`: shared data model (mirrors SPEC 7.1)
- `src/lib/api-types.ts`: request and response shapes of the API routes; the routes check them with `satisfies` and the apps import them
- `src/lib/exercises.ts`: exercise library and plain-language instructions (SPEC 5.6)
- `src/lib/store.ts`, `data.ts`: JSON data store; `clock.ts`: demo clock
- `src/lib/rules.ts`: rules engine (SPEC 6), pure functions with tests in `rules.test.ts`
- `src/lib/engine.ts`: applies rules, plan approvals, agent plan changes, call results
- `src/lib/careplan.ts`: care plan generator (Claude, with a default plan as fallback)
- `src/lib/seed.ts`: made-up patients and the session simulator for the demo clock
- `src/lib/report.ts`: outcome report (SPEC 6.4)
- `src/app/api/`: API routes
- `src/app/provider/`: provider app (component A); all its data goes through `_lib/api.ts`
- `src/app/m/`: member portal (component B); all its data goes through `_lib/api.ts`
