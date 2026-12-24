
import { randomUUID } from "crypto";
import mongoose from "mongoose";
import { processRecurringTransactions } from "./jobs/transactions.job";
import { dispatchPendingRecurringDigests } from "../services/recurring-digest.service";
import {
  RecurringTransactionLeaseLostError,
  type RecurringTransactionLease,
} from "./recurring-transaction-lease";

export const RECURRING_TRANSACTION_LOCK_ID = "recurring-transactions";
export const RECURRING_TRANSACTION_LEASE_MS = 15 * 60 * 1000;

const MAX_ATTEMPTS = 3;
const LOCK_COLLECTION = "daily_job_runs";
const LOCK_CLAIM_RETRIES = 5;

type DailyRunLock = import("mongodb").Document & {
  _id: string;
  status: "running" | "failed" | "completed";
  owner?: string;
  fencingToken: number;
  runDate?: string;
  lastCompletedRunDate?: string;
  leaseExpiresAt?: Date;
  attempts: number;
};

type LockLeaseIdentity = {
  owner: string;
  fencingToken: number;
  runDate: string;
};

type LockClaim =
  | { status: "acquired"; fencingToken: number }
  | { status: "busy" | "completed" };

export interface RecurringTransactionLockStore {
  acquire(
    runDate: string,
    owner: string,
    now: Date,
    leaseMs: number
  ): Promise<LockClaim>;

  renew(
    lease: LockLeaseIdentity,
    session: import("mongoose").ClientSession,
    now: Date,
    leaseMs: number
  ): Promise<boolean>;

  complete(
    lease: LockLeaseIdentity,
    now: Date
  ): Promise<boolean>;

  fail(
    lease: LockLeaseIdentity,
    now: Date
  ): Promise<boolean>;
}

export const getUtcRunDate = (date: Date) =>
  date.toISOString().slice(0, 10);

const isDuplicateKeyError = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === 11000;

const isWriteConflict = (error: unknown) => {
  if (!error || typeof error !== "object") return false;

  const candidate = error as {
    code?: number;
    codeName?: string;
    hasErrorLabel?: (label: string) => boolean;
  };

  return (
    candidate.code === 112 ||
    candidate.codeName === "WriteConflict" ||
    candidate.hasErrorLabel?.("TransientTransactionError") === true
  );
};

const pause = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const mongoLockStore: RecurringTransactionLockStore = {
  async acquire(runDate, owner, now, leaseMs) {
    if (mongoose.connection.readyState !== 1) {
      throw new Error(
        "MongoDB must be connected before claiming the recurring transaction lock."
      );
    }

    const locks =
      mongoose.connection.collection<DailyRunLock>(LOCK_COLLECTION);

    for (let retry = 0; retry < LOCK_CLAIM_RETRIES; retry++) {
      const current = await locks.findOne({
        _id: RECURRING_TRANSACTION_LOCK_ID,
      });

      if (current) {
        const lastCompletedRunDate = current.lastCompletedRunDate;

        if (
          current.status === "completed" &&
          typeof lastCompletedRunDate === "string" &&
          lastCompletedRunDate >= runDate
        ) {
          return { status: "completed" };
        }

        if (
          current.status === "running" &&
          current.leaseExpiresAt instanceof Date &&
          current.leaseExpiresAt > now
        ) {
          return { status: "busy" };
        }

        const fencingToken = current.fencingToken || 0;

        const filter: Record<string, unknown> = {
          _id: RECURRING_TRANSACTION_LOCK_ID,
          fencingToken,
          status: current.status,
        };

        if (current.status === "running") {
          filter.$or = [
            { leaseExpiresAt: { $lte: now } },
            { leaseExpiresAt: { $exists: false } },
          ];
        } else if (current.status === "completed") {
          filter.lastCompletedRunDate =
            typeof lastCompletedRunDate === "string"
              ? lastCompletedRunDate
              : { $exists: false };
        } else if (current.status !== "failed") {
          return { status: "busy" };
        }

        try {
          const claimed = await locks.updateOne(filter, {
            $set: {
              status: "running",
              owner,
              runDate,
              startedAt: now,
              leaseExpiresAt: new Date(now.getTime() + leaseMs),
              updatedAt: now,
            },
            $inc: { fencingToken: 1, attempts: 1 },
            $unset: {
              completedAt: "",
              failedAt: "",
              failureCode: "",
            },
          });

          if (claimed.matchedCount === 1) {
            return {
              status: "acquired",
              fencingToken: fencingToken + 1,
            };
          }
        } catch (error) {
          if (!isWriteConflict(error)) throw error;
        }

        await pause(100 * (retry + 1));
        continue;
      }

      try {
        await locks.insertOne({
          _id: RECURRING_TRANSACTION_LOCK_ID,
          jobName: "recurring-transactions",
          runDate,
          status: "running",
          owner,
          fencingToken: 1,
          attempts: 1,
          startedAt: now,
          leaseExpiresAt: new Date(now.getTime() + leaseMs),
          createdAt: now,
          updatedAt: now,
        });

        return { status: "acquired", fencingToken: 1 };
      } catch (error) {
        if (!isDuplicateKeyError(error) && !isWriteConflict(error)) {
          throw error;
        }
      }

      await pause(100 * (retry + 1));
    }

    return { status: "busy" };
  },

  async renew(lease, session, now, leaseMs) {
    const result = await mongoose.connection
      .collection<DailyRunLock>(LOCK_COLLECTION)
      .updateOne(
        {
          _id: RECURRING_TRANSACTION_LOCK_ID,
          owner: lease.owner,
          fencingToken: lease.fencingToken,
          runDate: lease.runDate,
          status: "running",
          leaseExpiresAt: { $gt: now },
        },
        {
          $set: {
            leaseExpiresAt: new Date(now.getTime() + leaseMs),
            updatedAt: now,
          },
        },
        { session }
      );

    return result.matchedCount === 1;
  },

  async complete(lease, now) {
    const result = await mongoose.connection
      .collection<DailyRunLock>(LOCK_COLLECTION)
      .updateOne(
        {
          _id: RECURRING_TRANSACTION_LOCK_ID,
          owner: lease.owner,
          fencingToken: lease.fencingToken,
          runDate: lease.runDate,
          status: "running",
          leaseExpiresAt: { $gt: now },
        },
        {
          $set: {
            status: "completed",
            lastCompletedRunDate: lease.runDate,
            completedAt: now,
            updatedAt: now,
          },
          $unset: { leaseExpiresAt: "" },
        }
      );

    return result.matchedCount === 1;
  },

  async fail(lease, now) {
    const result = await mongoose.connection
      .collection<DailyRunLock>(LOCK_COLLECTION)
      .updateOne(
        {
          _id: RECURRING_TRANSACTION_LOCK_ID,
          owner: lease.owner,
          fencingToken: lease.fencingToken,
          runDate: lease.runDate,
          status: "running",
          leaseExpiresAt: { $gt: now },
        },
        {
          $set: {
            status: "failed",
            failedAt: now,
            failureCode: "RecurringTransactionRunFailed",
            updatedAt: now,
          },
          $unset: { leaseExpiresAt: "" },
        }
      );

    return result.matchedCount === 1;
  },
};

type RunSource = "daily-run" | "scheduler";

type JobResult = {
  success: boolean;
  processedCount?: number;
  failedCount?: number;
};

type RunnerOptions = {
  store?: RecurringTransactionLockStore;
  executeJob?: (lease: RecurringTransactionLease) => Promise<JobResult>;
  dispatchDigests?: () => Promise<unknown>;
  now?: () => Date;
  sleep?: (milliseconds: number) => Promise<void>;
};

export const runRecurringTransactionsWithLock = async (
  source: RunSource,
  options: RunnerOptions = {}
) => {
  const store = options.store || mongoLockStore;

  const executeJob =
    options.executeJob || processRecurringTransactions;

  const dispatchDigests =
    options.dispatchDigests ??
    (options.executeJob ? undefined : dispatchPendingRecurringDigests);

  const now = options.now || (() => new Date());
  const sleep = options.sleep || pause;

  const runDate = getUtcRunDate(now());
  const owner = randomUUID();
  const logPrefix = `[${source}]`;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const claim = await store.acquire(
      runDate,
      owner,
      now(),
      RECURRING_TRANSACTION_LEASE_MS
    );

    if (claim.status !== "acquired") {
      console.log(
        `${logPrefix} Skipped recurring transactions for ${runDate} UTC; lock status is ${claim.status}.`
      );

      return {
        status: "skipped" as const,
        runDate,
        reason: claim.status,
      };
    }

    const leaseIdentity: LockLeaseIdentity = {
      owner,
      fencingToken: claim.fencingToken,
      runDate,
    };

    const lease: RecurringTransactionLease = {
      assertOwned: async (session) => {
        const renewed = await store.renew(
          leaseIdentity,
          session,
          now(),
          RECURRING_TRANSACTION_LEASE_MS
        );

        if (!renewed) {
          throw new RecurringTransactionLeaseLostError();
        }
      },
    };

    console.log(
      `${logPrefix} Started recurring transactions for ${runDate} UTC (attempt ${attempt}/${MAX_ATTEMPTS}).`
    );

    try {
      const result = await executeJob(lease);

      if (!result.success || (result.failedCount ?? 0) > 0) {
        throw new Error(
          `Recurring transaction job reported ${result.failedCount ?? 0} failed item(s).`
        );
      }

      // Complete the recurring job before attempting email delivery.
      if (!(await store.complete(leaseIdentity, now()))) {
        throw new RecurringTransactionLeaseLostError();
      }

      // Email failures must not retry the recurring transaction job.
      if (dispatchDigests) {
        try {
          const digestResult = await dispatchDigests();

          console.log(
            `${logPrefix} Recurring email digest dispatch finished.`,
            digestResult
          );
        } catch (error) {
          console.error(
            `${logPrefix} Recurring email digest dispatch failed. Pending emails will be retried later.`,
            error
          );
        }
      }

      console.log(
        `${logPrefix} Completed recurring transactions for ${runDate} UTC; processed ${result.processedCount ?? 0}.`
      );

      return {
        status: "completed" as const,
        runDate,
        processedCount: result.processedCount ?? 0,
      };
    } catch (error) {
      if (error instanceof RecurringTransactionLeaseLostError) {
        console.error(
          `${logPrefix} Stopped recurring transactions after losing lock ownership.`
        );

        throw error;
      }

      if (!(await store.fail(leaseIdentity, now()))) {
        console.error(
          `${logPrefix} Stopped recurring transactions because the lock is no longer owned.`
        );

        throw new RecurringTransactionLeaseLostError();
      }

      console.error(
        `${logPrefix} Failed recurring transactions for ${runDate} UTC (attempt ${attempt}/${MAX_ATTEMPTS}).`
      );

      if (attempt === MAX_ATTEMPTS) {
        throw new Error(
          `Recurring transaction job failed after ${MAX_ATTEMPTS} attempts.`
        );
      }

      const retryDelayMs = attempt * 10_000;

      console.log(
        `${logPrefix} Retrying recurring transactions in ${retryDelayMs / 1000} seconds.`
      );

      await sleep(retryDelayMs);
    }
  }

  throw new Error("Recurring transaction job did not complete.");
};
