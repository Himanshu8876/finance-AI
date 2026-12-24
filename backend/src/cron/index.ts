
import { startJobs } from "./scheduler";

let initializedJobs: ReturnType<typeof startJobs> | null = null;

export const initializeCrons = async () => {
  if (initializedJobs) {
    console.log("Cron jobs already initialized. Skipping duplicate setup.");
    return initializedJobs;
  }

  try {
    initializedJobs = startJobs();

    console.log(`⏰ ${initializedJobs.length} cron jobs initialized`);

    return initializedJobs;
  } catch (error) {
    console.error("CRON INIT ERROR:", error);
    return [];
  }
};
