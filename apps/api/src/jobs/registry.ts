import { accountJobHandlers } from "../accounts/erasure";
import type { EmailAdapter } from "../adapters/email";
import type { Database } from "../db/client";
import { sendComplaintReminders } from "../complaints/service";
import { sendKummiesReminders } from "../kummies/service";
import { sendRestockAlerts } from "../lists/service";
import { runOperations, type OperationsDeps } from "../operations/service";
import { processDueJobs } from "./outbox";
import type { Job } from "./types";
import { vatRateCheckJob } from "./vat-rates";

/** Jobs that need no database. */
export const jobs: readonly Job[] = [vatRateCheckJob()];

/**
 * All background jobs, in run order. With a database the outbox (e-mails, account erasure) runs on
 * every tick; M1/M2 add batch closing and notifications.
 */
export function createJobs(
  deps: { db?: Database; email?: EmailAdapter; operations?: OperationsDeps } = {},
): Job[] {
  const list: Job[] = [...jobs];
  // Operations first, so the e-mails they queue go out in the same tick.
  if (deps.operations) {
    const operations = deps.operations;
    list.push({
      name: "operations",
      schedule: "frequent",
      timeoutMs: 120_000,
      run: async ({ now, log }) => {
        const result = await runOperations(operations, now);
        log.info(
          `[operations] ${result.assigned} order(s) into batches, ${result.closed} batch(es) sent, ${result.tracked} parcel update(s)`,
        );
        if (result.waitingWithoutOffer.length > 0)
          log.info(`[operations] waiting without a supplier offer: ${result.waitingWithoutOffer.join(", ")}`);
      },
    });
  }
  if (deps.db) {
    const db = deps.db;
    // Before the outbox, so the reminders go out in the same tick (D-069).
    // Kummies about to expire: 14, 3 and 1 day before (D-031). Needs the shop's web address.
    const webUrl = deps.operations?.webUrl;
    if (webUrl) {
      // "Отново в наличност" for wished products (restocks opt-in, quiet hours respected, D-077).
      list.push({
        name: "restock-alerts",
        schedule: "frequent",
        timeoutMs: 60_000,
        run: async ({ now, log }) => {
          const sent = await sendRestockAlerts(db, webUrl, now);
          if (sent > 0) log.info(`[restocks] ${sent} e-mail(s) queued`);
        },
      });
      list.push({
        name: "kummies-reminders",
        schedule: "daily",
        timeoutMs: 120_000,
        run: async ({ log }) => {
          log.info(`[kummies] ${await sendKummiesReminders(db, webUrl)} reminder(s) queued`);
        },
      });
    }
    list.push({
      name: "complaint-reminders",
      schedule: "daily",
      timeoutMs: 60_000,
      run: async ({ log }) => {
        log.info(`[complaints] ${await sendComplaintReminders(db)} reminder(s) queued`);
      },
    });
  }
  if (deps.db && deps.email) {
    const { db, email } = deps;
    list.push({
      name: "outbox",
      schedule: "frequent",
      timeoutMs: 120_000,
      run: async ({ now, log }) => {
        const { done, failed } = await processDueJobs(db, accountJobHandlers(email), { now, log, limit: 50 });
        log.info(`[outbox] ${done} done, ${failed} failed`);
        if (failed > 0) throw new Error(`${failed} job(s) failed; they are retried with backoff`);
      },
    });
  }
  return list;
}
