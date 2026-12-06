// Creates or updates the on-page agent on ElevenLabs from src/lib/ui-agent/agent.ts.
//   ELEVENLABS_API_KEY=... npm run ui-agent
import { elevenLabsKey, pushUiAgent } from "../src/lib/ui-agent/agent";

async function main() {
  const key = elevenLabsKey();
  if (!key) throw new Error("Set ELEVENLABS_API_KEY");
  console.log(`Page agent ready: ${await pushUiAgent(key)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
