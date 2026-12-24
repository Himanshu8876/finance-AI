
import mongoose, { Schema, Types } from "mongoose";

export type RecurringEmailOutboxStatus =
  | "pending"
  | "processing"
  | "sent";

export interface RecurringEmailOutboxDocument {
  userId: Types.ObjectId;
  transactionId: Types.ObjectId;
  runDate: string;
  transaction: {
    title: string;
    type: string;
    amount: number;
    category: string;
    date: Date;
    paymentMethod: string;
    description?: string;
  };
  status: RecurringEmailOutboxStatus;
  attempts: number;
  processingToken?: string;
  processingUntil?: Date;
  messageId?: string;
  lastError?: string;
  sentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const recurringEmailOutboxSchema =
  new Schema<RecurringEmailOutboxDocument>(
    {
      userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
      transactionId: {
        type: Schema.Types.ObjectId,
        ref: "Transaction",
        required: true,
        unique: true,
      },
      runDate: {
        type: String,
        required: true,
      },
      transaction: {
        title: { type: String, required: true },
        type: { type: String, required: true },
        amount: { type: Number, required: true },
        category: { type: String, required: true },
        date: { type: Date, required: true },
        paymentMethod: { type: String, required: true },
        description: { type: String },
      },
      status: {
        type: String,
        enum: ["pending", "processing", "sent"],
        default: "pending",
        required: true,
      },
      attempts: {
        type: Number,
        default: 0,
      },
      processingToken: String,
      processingUntil: Date,
      messageId: String,
      lastError: String,
      sentAt: Date,
    },
    { timestamps: true }
  );

recurringEmailOutboxSchema.index({
  status: 1,
  runDate: 1,
  userId: 1,
});

recurringEmailOutboxSchema.index({
  status: 1,
  processingUntil: 1,
});

const RecurringEmailOutbox =
  mongoose.models.RecurringEmailOutbox ||
  mongoose.model<RecurringEmailOutboxDocument>(
    "RecurringEmailOutbox",
    recurringEmailOutboxSchema
  );

export default RecurringEmailOutbox;
