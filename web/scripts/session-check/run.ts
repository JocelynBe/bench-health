// Walks through a video session in headless Chrome, with a video file standing in for the camera.
//   npm run seed && npm run dev, then:
//   tsx scripts/session-check/run.ts <clip.mjpeg|clip.y4m> [base url] [member index]
// The clip should show someone doing sit-to-stand. Screenshots go to scripts/session-check/out/.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const [clip, base = "http://localhost:3000", memberIndex = "0"] = process.argv.slice(2);

async function main() {
  if (!clip) throw new Error("usage: run.ts <clip.mjpeg|clip.y4m> [base url] [member index]");
  const out = path.join(import.meta.dirname, "out");
  fs.mkdirSync(out, { recursive: true });
  const state = await (await fetch(`${base}/api/demo/state`)).json();
  const token = state.members[Number(memberIndex)].member_link.split("/").pop();
  const me = await (await fetch(`${base}/api/me?t=${token}`)).json();
  if (!me.today_session) throw new Error("this member has no session today");
  console.log(`session ${me.today_session.link}`);

  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    channel: process.env.CHROME_PATH ? undefined : "chrome",
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${path.resolve(clip)}`, "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("console", (m) => m.text().startsWith("coach") && console.log(`    ${m.text()}`));
  page.on("pageerror", (e) => console.error(`[page] ${e.message}\n${(e.stack ?? "").split("\n").slice(1, 4).join("\n")}`));
  let shot = 0;
  const snap = async (name: string) => page.screenshot({ path: path.join(out, `${String(++shot).padStart(2, "0")}-${name}.png`) });

  await page.goto(`${base}${me.today_session.link}&delegate=cpu`);
  await page.getByRole("radio", { name: "2", exact: true }).click();
  await page.waitForTimeout(6000);
  await snap("ready");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByTestId("countdown").waitFor({ timeout: 90_000 });
  await page.waitForTimeout(6000);
  await snap("up-next");

  const finish = page.getByTestId("summary");
  let last = "";
  // The screen can move on between a visibility check and the read that follows it.
  const text = (l: ReturnType<typeof page.locator>) => l.innerText({ timeout: 1000 }).catch(() => "");
  for (let i = 0; i < 600 && !(await finish.isVisible()); i++) {
    const done = page.getByRole("button", { name: "Done", exact: true });
    const startNow = page.getByRole("button", { name: "Start now" });
    if (await done.isVisible()) {
      await snap("untracked");
      await done.click();
    } else if (await startNow.isVisible()) await startNow.click();
    else if (await page.getByTestId("step").isVisible()) {
      const now = `${await text(page.getByTestId("step"))} | ${await text(page.getByTestId("banner"))}`.replace(/\n/g, " ");
      if (now !== last) {
        console.log(now);
        await snap("tutorial");
        last = now;
      }
    } else if (await page.getByTestId("reps").isVisible()) {
      const now = `${await text(page.locator(".card").first())} | reps ${await text(page.getByTestId("reps"))} | ${await text(page.getByTestId("banner"))}`.replace(/\n/g, " ");
      if (now !== last) {
        console.log(now);
        if (now.split("|")[1] !== last.split("|")[1]) await snap("exercise");
        last = now;
      }
    } else if (await page.getByTestId("talk").isVisible()) {
      // The talk after the exercises: report severe pain by touch, and wait for the coach to act on the profile.
      await page.waitForTimeout(6000);
      await snap("talk");
      await page.getByRole("radio", { name: "9", exact: true }).click();
      await page.locator('[data-testid="activity"] [data-kind="escalated"]').waitFor({ timeout: 60_000 }).catch(() => console.log("the coach did not escalate"));
      await page.waitForTimeout(8000);
      console.log(await page.getByTestId("activity").innerText());
      await snap("talk-escalated");
      if (await page.getByTestId("talk").isVisible()) await page.getByRole("button", { name: "Finish" }).click();
    }
    await page.waitForTimeout(500);
  }
  await finish.waitFor();
  await snap("done");
  console.log(await page.getByTestId("summary").innerText());
  const saved = await (await fetch(`${base}/api/sessions/${me.today_session.id}/results?t=${token}`)).json();
  console.log(JSON.stringify(saved, null, 1));
  const detail = await (await fetch(`${base}/api/sessions/${me.today_session.id}/profile?t=${token}&node=alerts`)).json();
  console.log(`alerts: ${detail.content}`);
  // Without the talk (no voice coach), the portal's check-in asks about pain instead.
  if (await page.getByRole("link", { name: "Check in" }).isVisible()) {
    await page.getByRole("link", { name: "Check in" }).click();
    await page.waitForURL(/\/checkin\?session=/);
    await page.waitForTimeout(1500);
    await snap("checkin");
  } else {
    await page.getByRole("link", { name: "Back to home" }).click();
    await page.waitForURL(/\/m\//);
  }
  console.log(`then: ${page.url().replace(base, "")}`);
  await browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
