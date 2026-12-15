import type { ClientSession } from "mongoose";

export interface RecurringTransactionLease {
  assertOwned(session: ClientSession): Promise<void>;
}

export class RecurringTransactionLeaseLostError extends Error {
  constructor() {
    super("Recurring transaction lock ownership was lost.");
    this.name = "RecurringTransactionLeaseLostError";
  }
}
