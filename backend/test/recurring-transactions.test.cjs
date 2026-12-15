const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  getUtcRunDate,
  runRecurringTransactionsWithLock,
} = require("../src/cron/recurring-transactions-lock");
const {
  buildRecurringSourceFilter,
  runRecurringOccurrenceTransaction,
  StaleRecurringTransactionError,
} = require("../src/cron/jobs/transactions.job");
const { RecurringTransactionLeaseLostError } = require("../src/cron/recurring-transaction-lease");

class MemoryLockStore {
  state = null;
  failedCount = 0;

  async acquire(runDate, owner, now, leaseMs) {
    if (
      this.state?.status === "completed" &&
      this.state.lastCompletedRunDate >= runDate
    ) {
      return { status: "completed" };
    }

    if (
      this.state?.status === "running" &&
      this.state.leaseExpiresAt > now
    ) {
      return { status: "busy" };
    }

    const fencingToken = (this.state?.fencingToken || 0) + 1;
    this.state = {
      status: "running",
      owner,
      runDate,
      fencingToken,
      leaseExpiresAt: new Date(now.getTime() + leaseMs),
    };
    return { status: "acquired", fencingToken };
  }

  async renew(lease, _session, now, leaseMs) {
    if (!this.owns(lease) || this.state.leaseExpiresAt <= now) return false;
    this.state.leaseExpiresAt = new Date(now.getTime() + leaseMs);
    return true;
  }

  async complete(lease, now) {
    if (!this.owns(lease) || this.state.leaseExpiresAt <= now) return false;
    this.state.status = "completed";
    this.state.lastCompletedRunDate = lease.runDate;
    return true;
  }

  async fail(lease, now) {
    this.failedCount++;
    if (!this.owns(lease) || this.state.leaseExpiresAt <= now) return false;
    this.state.status = "failed";
    return true;
  }

  owns(lease) {
    return (
      this.state?.status === "running" &&
      this.state.owner === lease.owner &&
      this.state.fencingToken === lease.fencingToken &&
      this.state.runDate === lease.runDate
    );
  }
}

const successfulJob = async () => ({
  success: true,
  processedCount: 1,
  failedCount: 0,
});

test("concurrent runner attempts execute the job once", async () => {
  const store = new MemoryLockStore();
  let releaseFirstJob;
  const firstJobPaused = new Promise((resolve) => {
    releaseFirstJob = resolve;
  });
  let executions = 0;
  const options = {
    store,
    now: () => new Date("2025-01-02T00:05:00.000Z"),
    sleep: async () => {},
  };

  const first = runRecurringTransactionsWithLock("daily-run", {
    ...options,
    executeJob: async () => {
      executions++;
      await firstJobPaused;
      return successfulJob();
    },
  });
  const second = runRecurringTransactionsWithLock("scheduler", {
    ...options,
    executeJob: async () => {
      executions++;
      return successfulJob();
    },
  });

  const secondResult = await second;
  releaseFirstJob();
  const firstResult = await first;

  assert.equal(executions, 1);
  assert.equal(secondResult.status, "skipped");
  assert.equal(firstResult.status, "completed");
});

test("expired lease can be reclaimed and fences the previous owner", async () => {
  const store = new MemoryLockStore();
  const start = new Date("2025-01-02T00:00:00.000Z");
  const first = await store.acquire("2025-01-02", "owner-1", start, 1000);
  assert.equal(first.status, "acquired");

  const afterExpiry = new Date(start.getTime() + 1001);
  const replacement = await store.acquire(
    "2025-01-02",
    "owner-2",
    afterExpiry,
    1000
  );
  assert.equal(replacement.status, "acquired");
  assert.equal(replacement.fencingToken, first.fencingToken + 1);

  const oldOwnerRenewed = await store.renew(
    {
      owner: "owner-1",
      fencingToken: first.fencingToken,
      runDate: "2025-01-02",
    },
    {},
    afterExpiry,
    1000
  );
  assert.equal(oldOwnerRenewed, false);
});

test("runner stops without retrying when its transaction loses lease ownership", async () => {
  const store = new MemoryLockStore();
  store.renew = async () => false;
  let transactionWorkStarted = false;

  await assert.rejects(
    runRecurringTransactionsWithLock("daily-run", {
      store,
      now: () => new Date("2025-01-02T00:05:00.000Z"),
      sleep: async () => {},
      executeJob: async (lease) => {
        await lease.assertOwned({});
        transactionWorkStarted = true;
        return successfulJob();
      },
    }),
    RecurringTransactionLeaseLostError
  );

  assert.equal(transactionWorkStarted, false);
  assert.equal(store.failedCount, 0);
});

test("run date remains the UTC date captured before crossing midnight", async () => {
  assert.equal(getUtcRunDate(new Date("2025-01-02T23:59:59.999Z")), "2025-01-02");
  assert.equal(getUtcRunDate(new Date("2025-01-03T00:00:00.000Z")), "2025-01-03");

  const store = new MemoryLockStore();
  const times = [
    new Date("2025-01-02T23:59:59.999Z"),
    new Date("2025-01-03T00:00:00.001Z"),
    new Date("2025-01-03T00:00:00.002Z"),
  ];
  const result = await runRecurringTransactionsWithLock("daily-run", {
    store,
    now: () => times.shift() || new Date("2025-01-03T00:00:00.003Z"),
    executeJob: successfulJob,
  });

  assert.equal(result.runDate, "2025-01-02");
  assert.equal(store.state.lastCompletedRunDate, "2025-01-02");
});

test("an active run blocks a second UTC date across midnight", async () => {
  const store = new MemoryLockStore();
  let releaseFirstJob;
  const firstJobPaused = new Promise((resolve) => {
    releaseFirstJob = resolve;
  });
  let nextDayExecutions = 0;

  const firstRun = runRecurringTransactionsWithLock("daily-run", {
    store,
    now: () => new Date("2025-01-02T23:59:59.000Z"),
    executeJob: async () => {
      await firstJobPaused;
      return successfulJob();
    },
  });
  const overlappingRun = await runRecurringTransactionsWithLock("scheduler", {
    store,
    now: () => new Date("2025-01-03T00:00:01.000Z"),
    executeJob: async () => {
      nextDayExecutions++;
      return successfulJob();
    },
  });

  assert.equal(overlappingRun.status, "skipped");
  assert.equal(overlappingRun.reason, "busy");
  assert.equal(nextDayExecutions, 0);

  releaseFirstJob();
  await firstRun;
  const followingRun = await runRecurringTransactionsWithLock("scheduler", {
    store,
    now: () => new Date("2025-01-03T00:01:00.000Z"),
    executeJob: async () => {
      nextDayExecutions++;
      return successfulJob();
    },
  });

  assert.equal(followingRun.status, "completed");
  assert.equal(followingRun.runDate, "2025-01-03");
  assert.equal(nextDayExecutions, 1);
});

test("stale source date aborts before advancing the source", async () => {
  const expectedDate = new Date("2025-01-01T00:00:00.000Z");
  const committedState = {
    occurrences: [],
    sourceDate: new Date("2025-02-01T00:00:00.000Z"),
  };
  let stagedState;
  const session = {
    async withTransaction(callback) {
      stagedState = {
        occurrences: [...committedState.occurrences],
        sourceDate: committedState.sourceDate,
      };
      await callback();
      committedState.occurrences = stagedState.occurrences;
      committedState.sourceDate = stagedState.sourceDate;
    },
  };

  await assert.rejects(
    runRecurringOccurrenceTransaction({
      occurrence: { id: "copy-1" },
      sourceFilter: buildRecurringSourceFilter("source-1", expectedDate),
      sourceUpdate: {
        $set: {
          nextRecurringDate: new Date("2025-02-01T00:00:00.000Z"),
          lastProcessed: new Date("2025-01-01T00:00:00.000Z"),
        },
      },
      session,
      lease: { assertOwned: async () => {} },
      persistence: {
        createOccurrence: async (occurrence) => {
          stagedState.occurrences.push(occurrence);
        },
        updateSource: async (actualFilter, update) => {
          assert.equal(actualFilter._id, "source-1");
          assert.equal(
            actualFilter.nextRecurringDate.getTime(),
            expectedDate.getTime()
          );
          if (
            stagedState.sourceDate.getTime() !==
            actualFilter.nextRecurringDate.getTime()
          ) {
            return { matchedCount: 0, modifiedCount: 0 };
          }
          stagedState.sourceDate = update.$set.nextRecurringDate;
          return { matchedCount: 1, modifiedCount: 1 };
        },
      },
    }),
    StaleRecurringTransactionError
  );

  assert.deepEqual(committedState.occurrences, []);
  assert.equal(
    committedState.sourceDate.getTime(),
    new Date("2025-02-01T00:00:00.000Z").getTime()
  );
});

test("failed recurring transaction rolls back the created occurrence", async () => {
  const committedState = {
    occurrences: [],
    sourceDate: new Date("2025-01-01T00:00:00.000Z"),
  };
  let stagedState;
  const session = {
    async withTransaction(callback) {
      stagedState = {
        occurrences: [...committedState.occurrences],
        sourceDate: committedState.sourceDate,
      };
      await callback();
      committedState.occurrences = stagedState.occurrences;
      committedState.sourceDate = stagedState.sourceDate;
    },
  };
  const expectedDate = new Date("2025-01-01T00:00:00.000Z");

  await assert.rejects(
    runRecurringOccurrenceTransaction({
        occurrence: { id: "copy-1" },
        sourceFilter: buildRecurringSourceFilter("source-1", expectedDate),
        sourceUpdate: {
          $set: {
            nextRecurringDate: new Date("2025-02-01T00:00:00.000Z"),
            lastProcessed: new Date("2025-01-02T00:00:00.000Z"),
          },
        },
        session,
        lease: { assertOwned: async () => {} },
        persistence: {
          createOccurrence: async (occurrence) => {
            stagedState.occurrences.push(occurrence);
          },
          updateSource: async () => {
            throw new Error("simulated source update failure");
          },
        },
      }),
    /simulated source update failure/
  );

  assert.deepEqual(committedState.occurrences, []);
  assert.equal(committedState.sourceDate.getTime(), expectedDate.getTime());
});

test("a completed UTC date cannot create a duplicate occurrence", async () => {
  const store = new MemoryLockStore();
  let occurrences = 0;
  const options = {
    store,
    now: () => new Date("2025-01-02T00:05:00.000Z"),
    executeJob: async () => {
      occurrences++;
      return successfulJob();
    },
  };

  const firstRun = await runRecurringTransactionsWithLock("daily-run", options);
  const secondRun = await runRecurringTransactionsWithLock("scheduler", options);

  assert.equal(firstRun.status, "completed");
  assert.equal(secondRun.status, "skipped");
  assert.equal(occurrences, 1);
});
