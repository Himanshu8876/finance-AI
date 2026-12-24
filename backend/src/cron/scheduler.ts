
import cron from "node-cron";
import { runRecurringTransactionsWithLock } from "./recurring-transactions-lock";
import { dispatchPendingRecurringDigests } from "../services/recurring-digest.service";

type JobResult = { status: "completed" | "skipped" };

const scheduleJob = (
  name: string,
  time: string,
  job: () => Promise<JobResult>
) => {
  return cron.schedule(
    time,
    async () => {
      try {
        const result = await job();

        console.log(
          result.status === "skipped"
            ? `${name} skipped`
            : `${name} completed`
        );
      } catch (error) {
        console.log(`${name} failed`, error);
      }
    },
    {
      scheduled: true,
      timezone: "UTC",
    }
  );
};

export const startJobs = () => {
  return [
    // Existing daily recurring transaction job.
    scheduleJob("Transactions", "5 0 * * *", () =>
      runRecurringTransactionsWithLock("scheduler")
    ),

    // Retry pending recurring digest emails every 5 minutes.
    scheduleJob("Recurring digest retry", "*/5 * * * *", async () => {
      const result = await dispatchPendingRecurringDigests();

      console.log(
        `Digest retry result: sent=${result.sent}, failed=${result.failed}`
      );

      return { status: "completed" };
    }),
  ];
};
