import cron from "node-cron";
import { runRecurringTransactionsWithLock } from "./recurring-transactions-lock";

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
          result.status === "skipped" ? `${name} skipped` : `${name} completed`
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
    scheduleJob("Transactions", "5 0 * * *", () =>
      runRecurringTransactionsWithLock("scheduler")
    ),
  ];
};