
import cron from "node-cron";
import { runRecurringTransactionsWithLock } from "./recurring-transactions-lock";
import { dispatchPendingRecurringDigests } from "../services/recurring-digest.service";
import { processReportJob } from "./jobs/report.job";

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
        console.error(`${name} failed`, error);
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
    // Daily recurring transaction job.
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

    // Monthly financial reports on the 1st at 00:00 UTC (05:30 IST).
    scheduleJob("Monthly reports", "0 0 1 * *", async () => {
      const result = await processReportJob();

      if (!result.success) {
        throw new Error(result.error);
      }

      const processedCount = result.processedCount ?? 0;
      const failedCount = result.failedCount ?? 0;

      console.log(
        `Monthly reports: processed=${processedCount}, failed=${failedCount}`
      );

      return {
        status: processedCount > 0 ? "completed" : "skipped",
      };
    }),
  ];
};
