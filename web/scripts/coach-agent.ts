// Creates or updates the voice coach agent on ElevenLabs from src/lib/session/coach-agent.ts.
//   ELEVENLABS_API_KEY=... npm run coach-agent
import { elevenLabsKey, pushCoachAgent } from "../src/lib/session/coach-agent";

async function main() {
  const key = elevenLabsKey();
  if (!key) throw new Error("Set ELEVENLABS_API_KEY");
  console.log(`Coach agent ready: ${await pushCoachAgent(key)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
