process.env.TZ = "UTC";

const runDaily = async () => {
  const [{ default: mongoose }, { Env }, { runRecurringTransactionsWithLock }] =
    await Promise.all([
      import("mongoose"),
      import("./config/env.config"),
      import("./cron/recurring-transactions-lock"),
    ]);

  if (process.argv.includes("--dry-run")) {
    console.log(
      "[daily-run] Dry run verified configuration and command; no database connection or jobs executed."
    );
    return;
  }

  try {
    await mongoose.connect(Env.MONGO_URI, {
      serverSelectionTimeoutMS: 8000,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 30000,
    });

    await runRecurringTransactionsWithLock("daily-run");
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
};

runDaily().catch((error: unknown) => {
  const failureType = error instanceof Error ? error.name : "UnknownError";
  console.error(`[daily-run] Runner failed before completion (${failureType}).`);
  process.exitCode = 1;
});
