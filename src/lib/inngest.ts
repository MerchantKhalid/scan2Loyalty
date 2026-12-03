import { Inngest } from "inngest";
import { db } from "./db";
import { processDueAutomations, ensureBirthdayAutomations } from "./automation";
import { sendCampaignBatch, startCampaign } from "./campaigns";
import { expirePoints } from "./loyalty";
import { applyRetention } from "./customers";

export const inngest = new Inngest({ id: "scan2loyalty" });

/** Every 5 min: run due automations (feedback, reminders, birthdays). Atomic claims make overlap safe. */
export const automationTick = inngest.createFunction(
  { id: "automation-tick", retries: 2 },
  { cron: "*/5 * * * *" },
  async ({ step }) => step.run("process-due", () => processDueAutomations(100)),
);

/** Every 5 min: pick up SCHEDULED campaigns whose time has come. */
export const campaignScheduler = inngest.createFunction(
  { id: "campaign-scheduler" },
  { cron: "*/5 * * * *" },
  async ({ step }) => {
    const due = await step.run("find-due", async () => (await db.campaign.findMany({ where: { status: "SCHEDULED", scheduledAt: { lte: new Date() } }, select: { id: true } })).map((c) => c.id));
    if (due.length) await step.sendEvent("fan-out", due.map((id) => ({ name: "campaign/send", data: { campaignId: id } })));
    return { due: due.length };
  },
);

/** Sends one campaign in resumable batches (each batch is its own retryable step). */
export const campaignSend = inngest.createFunction(
  { id: "campaign-send", retries: 3, concurrency: { limit: 2 } },
  { event: "campaign/send" },
  async ({ event, step }) => {
    const id = event.data.campaignId as string;
    const started = await step.run("start", () => startCampaign(id));
    // If another worker already claimed it (status SENDING) we still help drain the queue; atomic claims prevent dupes.
    let remaining = 1, i = 0;
    while (remaining > 0 && i < 200) remaining = await step.run(`batch-${i++}`, () => sendCampaignBatch(id, 50));
    return { started, batches: i };
  },
);

export const dailyMaintenance = inngest.createFunction(
  { id: "daily-maintenance" },
  { cron: "0 3 * * *" },
  async ({ step }) => ({
    birthdays: await step.run("birthdays", ensureBirthdayAutomations),
    expired: await step.run("expire-points", expirePoints),
    retention: await step.run("retention", applyRetention),
  }),
);

export const functions = [automationTick, campaignScheduler, campaignSend, dailyMaintenance];
