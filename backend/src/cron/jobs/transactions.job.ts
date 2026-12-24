
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import TransactionModel from "../../models/transaction.model";
import RecurringEmailOutbox from "../../models/recurring-email-outbox.model";
import { calculateNextOccurrence } from "../../utils/helper";
import {
  RecurringTransactionLeaseLostError,
  type RecurringTransactionLease,
} from "../recurring-transaction-lease";

type RecurringSourceFilter<Id> = {
  _id: Id;
  nextRecurringDate: Date;
  isRecurring: true;
};

type RecurringSourceUpdate = {
  $set: {
    nextRecurringDate: Date;
    lastProcessed: Date;
  };
};

type OccurrencePersistence<Occurrence, Id> = {
  createOccurrence: (
    occurrence: Occurrence,
    session: ClientSession
  ) => Promise<unknown>;
  updateSource: (
    filter: RecurringSourceFilter<Id>,
    update: RecurringSourceUpdate,
    session: ClientSession
  ) => Promise<{ matchedCount: number; modifiedCount: number }>;
};

export class StaleRecurringTransactionError extends Error {
  constructor() {
    super(
      "Recurring transaction changed before its occurrence could be applied."
    );
    this.name = "StaleRecurringTransactionError";
  }
}

export const buildRecurringSourceFilter = <Id>(
  id: Id,
  expectedNextDate: Date
): RecurringSourceFilter<Id> => ({
  _id: id,
  nextRecurringDate: expectedNextDate,
  isRecurring: true,
});

export const applyRecurringOccurrence = async <Occurrence, Id>({
  occurrence,
  sourceFilter,
  sourceUpdate,
  session,
  lease,
  persistence,
}: {
  occurrence: Occurrence;
  sourceFilter: RecurringSourceFilter<Id>;
  sourceUpdate: RecurringSourceUpdate;
  session: ClientSession;
  lease: RecurringTransactionLease;
  persistence: OccurrencePersistence<Occurrence, Id>;
}) => {
  await lease.assertOwned(session);
  await persistence.createOccurrence(occurrence, session);

  const updated = await persistence.updateSource(
    sourceFilter,
    sourceUpdate,
    session
  );

  if (updated.matchedCount !== 1 || updated.modifiedCount !== 1) {
    throw new StaleRecurringTransactionError();
  }

  await lease.assertOwned(session);
};

export const runRecurringOccurrenceTransaction = async <Occurrence, Id>(
  input: {
    occurrence: Occurrence;
    sourceFilter: RecurringSourceFilter<Id>;
    sourceUpdate: RecurringSourceUpdate;
    session: ClientSession;
    lease: RecurringTransactionLease;
    persistence: OccurrencePersistence<Occurrence, Id>;
  }
) =>
  input.session.withTransaction(
    () => applyRecurringOccurrence(input),
    { maxCommitTimeMS: 20000 }
  );

export const processRecurringTransactions = async (
  lease: RecurringTransactionLease
) => {
  const now = new Date();
  const runDate = now.toISOString().slice(0, 10);

  let processedCount = 0;
  let failedCount = 0;

  try {
    const transactionCursor = TransactionModel.find({
      isRecurring: true,
      nextRecurringDate: { $lte: now },
    }).cursor();

    console.log("Starting recurring process");

    for await (const tx of transactionCursor) {
      const expectedNextDate = tx.nextRecurringDate!;

      const nextDate = calculateNextOccurrence(
        expectedNextDate,
        tx.recurringInterval!
      );

      const session = await mongoose.startSession();

      try {
        const occurrence = {
          ...tx.toObject(),
          _id: new mongoose.Types.ObjectId(),
          title: `Recurring - ${tx.title}`,
          date: expectedNextDate,
          isRecurring: false,
          nextRecurringDate: null,
          recurringInterval: null,
          lastProcessed: null,
          createdAt: undefined,
          updatedAt: undefined,
        };

        await runRecurringOccurrenceTransaction({
          occurrence,
          sourceFilter: buildRecurringSourceFilter(
            tx._id,
            expectedNextDate
          ),
          sourceUpdate: {
            $set: {
              nextRecurringDate: nextDate,
              lastProcessed: now,
            },
          },
          session,
          lease,
          persistence: {
            createOccurrence: async (document, transactionSession) => {
              // 1. Create the generated transaction.
              await TransactionModel.create([document], {
                session: transactionSession,
              });

              // 2. Create its email outbox record in the same transaction.
              await RecurringEmailOutbox.create(
                [
                  {
                    userId: tx.userId,
                    transactionId: document._id,
                    runDate,
                    transaction: {
                      title: document.title,
                      type: document.type,
                      amount: document.amount,
                      category: document.category,
                      date: document.date,
                      paymentMethod: document.paymentMethod,
                      description: document.description,
                    },
                    status: "pending",
                  },
                ],
                {
                  session: transactionSession,
                }
              );
            },

            updateSource: (filter, update, transactionSession) =>
              TransactionModel.updateOne(filter, update, {
                session: transactionSession,
              }),
          },
        });

        processedCount++;
      } catch (error) {
        if (error instanceof RecurringTransactionLeaseLostError) {
          throw error;
        }

        failedCount++;
        console.error(`Failed recurring transaction: ${tx._id}`, error);
      } finally {
        await session.endSession();
      }
    }

    console.log(`✅ Processed: ${processedCount} transactions`);
    console.log(`❌ Failed: ${failedCount} transactions`);

    return {
      success: true,
      processedCount,
      failedCount,
    };
  } catch (error) {
    if (error instanceof RecurringTransactionLeaseLostError) {
      throw error;
    }

    console.error("Error processing recurring transactions", error);

    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
};
