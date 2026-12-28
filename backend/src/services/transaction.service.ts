
import { BadRequestException, NotFoundException } from "../utils/app-error";
import { calculateNextOccurrence } from "../utils/helper";
import axios from "axios";
// Update the import path if the file is named differently or located elsewhere
import {
  CreateTransactionType,
  UpdateTransactionType,
} from "../validators/transaction.validator";
import TransactionModel, {
  TransactionTypeEnum,
} from "../models/transaction.model";
import { Env } from "../config/env.config";
import {
  receiptPrompt,
  transactionHistoryPrompt,
} from "../utils/prompt";

export const createTransactionService = async (
  body: CreateTransactionType,
  userId: string
) => {
  let nextRecurringDate: Date | undefined;
  const currentDate = new Date();

  if (body.isRecurring && body.recurringInterval) {
    const calulatedDate = calculateNextOccurrence(
      body.date,
      body.recurringInterval
    );

    nextRecurringDate =
      calulatedDate < currentDate
        ? calculateNextOccurrence(currentDate, body.recurringInterval)
        : calulatedDate;
  }

  const transaction = await TransactionModel.create({
    ...body,
    userId,
    category: body.category,
    amount: Number(body.amount),
    isRecurring: body.isRecurring || false,
    recurringInterval: body.recurringInterval || null,
    nextRecurringDate,
    lastProcessed: null,
  });

  return transaction;
};

export const getAllTransactionService = async (
  userId: string,
  filters: {
    keyword?: string;
    type?: keyof typeof TransactionTypeEnum;
    recurringStatus?: "RECURRING" | "NON_RECURRING";
  },
  pagination: {
    pageSize: number;
    pageNumber: number;
  }
) => {
  const { keyword, type, recurringStatus } = filters;

  const filterConditions: Record<string, any> = {
    userId,
  };

  if (keyword) {
    filterConditions.$or = [
      { title: { $regex: keyword, $options: "i" } },
      { category: { $regex: keyword, $options: "i" } },
    ];
  }

  if (type) {
    filterConditions.type = type;
  }

  if (recurringStatus) {
    if (recurringStatus === "RECURRING") {
      filterConditions.isRecurring = true;
    } else if (recurringStatus === "NON_RECURRING") {
      filterConditions.isRecurring = false;
    }
  }

  const { pageSize, pageNumber } = pagination;
  const skip = (pageNumber - 1) * pageSize;

  const [transations, totalCount] = await Promise.all([
    TransactionModel.find(filterConditions)
      .skip(skip)
      .limit(pageSize)
      .sort({ createdAt: -1 }),
    TransactionModel.countDocuments(filterConditions),
  ]);

  const totalPages = Math.ceil(totalCount / pageSize);

  return {
    transations,
    pagination: {
      pageSize,
      pageNumber,
      totalCount,
      totalPages,
      skip,
    },
  };
};


export const getTransactionByIdService = async (
  userId: string,
  transactionId: string
) => {
  const transaction = await TransactionModel.findOne({
    _id: transactionId,
    userId,
  });
  if (!transaction) throw new NotFoundException("Transaction not found");

  return transaction;
};

export const duplicateTransactionService = async (
  userId: string,
  transactionId: string
) => {
  const transaction = await TransactionModel.findOne({
    _id: transactionId,
    userId,
  });
  if (!transaction) throw new NotFoundException("Transaction not found");

  const duplicated = await TransactionModel.create({
    ...transaction.toObject(),
    _id: undefined,
    title: `Duplicate - ${transaction.title}`,
    description: transaction.description
      ? `${transaction.description} (Duplicate)`
      : "Duplicated transaction",
    isRecurring: false,
    recurringInterval: undefined,
    nextRecurringDate: undefined,
    createdAt: undefined,
    updatedAt: undefined,
  });

  return duplicated;
};


export const updateTransactionService = async (
  userId: string,
  transactionId: string,
  body: UpdateTransactionType
) => {
  const existingTransaction = await TransactionModel.findOne({
    _id: transactionId,
    userId,
  });
  if (!existingTransaction)
    throw new NotFoundException("Transaction not found");

  const now = new Date();
  const isRecurring = body.isRecurring ?? existingTransaction.isRecurring;

  const date =
    body.date !== undefined ? new Date(body.date) : existingTransaction.date;

  const recurringInterval =
    body.recurringInterval || existingTransaction.recurringInterval;

  let nextRecurringDate: Date | undefined;

  if (isRecurring && recurringInterval) {
    const calulatedDate = calculateNextOccurrence(date, recurringInterval);

    nextRecurringDate =
      calulatedDate < now
        ? calculateNextOccurrence(now, recurringInterval)
        : calulatedDate;
  }

  existingTransaction.set({
    ...(body.title && { title: body.title }),
    ...(body.description && { description: body.description }),
    ...(body.category && { category: body.category }),
    ...(body.type && { type: body.type }),
    ...(body.paymentMethod && { paymentMethod: body.paymentMethod }),
    ...(body.amount !== undefined && { amount: Number(body.amount) }),
    date,
    isRecurring,
    recurringInterval,
    nextRecurringDate,
  });

  await existingTransaction.save();

  return;
};

export const deleteTransactionService = async (
  userId: string,
  transactionId: string
) => {
  const deleted = await TransactionModel.findByIdAndDelete({
    _id: transactionId,
    userId,
  });
  if (!deleted) throw new NotFoundException("Transaction not found");

  return;
};

export const bulkDeleteTransactionService = async (
  userId: string,
  transactionIds: string[]
) => {
  const result = await TransactionModel.deleteMany({
    _id: { $in: transactionIds },
    userId,
  });

  if (result.deletedCount === 0)
    throw new NotFoundException("No transations found");

  return {
    sucess: true,
    deletedCount: result.deletedCount,
  };
};

export const bulkTransactionService = async (
  userId: string,
  transactions: CreateTransactionType[]
) => {
  try {
    const bulkOps = transactions.map((tx) => ({
      insertOne: {
        document: {
          ...tx,
          userId,
          isRecurring: false,
          nextRecurringDate: null,
          recurringInterval: null,
          lastProcesses: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      },
    }));

    const result = await TransactionModel.bulkWrite(bulkOps, {
      ordered: true,
    });

    return {
      insertedCount: result.insertedCount,
      success: true,
    };
  } catch (error) {
    throw error;
  }
};


export const scanReceiptService = async (
  file: Express.Multer.File | undefined
) => {
  if (!file) throw new BadRequestException("No file uploaded");

  try {
    if (!file.path) {
      throw new BadRequestException("Failed to upload file");
    }

    const responseData = await axios.get(file.path, {
      responseType: "arraybuffer",
    });

    const base64String = Buffer.from(responseData.data).toString("base64");

    if (!base64String) {
      throw new BadRequestException("Could not process file");
    }

    const mimeType = file.mimetype;

    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      throw new BadRequestException("Unsupported receipt image format");
    }

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${Env.GROQ_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "qwen/qwen3.8-27b",
          messages: [
            {
              role: "system",
              content:
                "You are a receipt scanning assistant. Extract transaction information accurately. Return only a valid JSON object matching the requested format. Never invent missing information.",
            },
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: receiptPrompt,
                },
                {
                  type: "image_url",
                  image_url: {
                    url: `data:${mimeType};base64,${base64String}`,
                  },
                },
              ],
            },
          ],
          temperature: 0,
          response_format: {
            type: "json_object",
          },
        }),
        signal: AbortSignal.timeout(60000),
      }
    );

    if (!response.ok) {
      const errorBody = await response.text();

      console.error(`Groq receipt API error (${response.status}):`, errorBody);

      return {
        error: "Receipt scanning service unavailable",
      };
    }

    const result = await response.json();

    const content = result.choices?.[0]?.message?.content;

    if (!content || typeof content !== "string") {
      return {
        error: "Could not read receipt content",
      };
    }

    const cleanedText = content
      .replace(/```(?:json)?/gi, "")
      .replace(/```/g, "")
      .trim();

    const data = JSON.parse(cleanedText);

    if (
      typeof data.amount !== "number" ||
      !Number.isFinite(data.amount) ||
      data.amount <= 0 ||
      typeof data.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data.date) ||
      Number.isNaN(Date.parse(data.date))
    ) {
      return {
        error: "Receipt missing required information",
      };
    }

    return {
      title: data.title || "Receipt",
      amount: data.amount,
      date: data.date,
      description: data.description,
      category: data.category,
      paymentMethod: data.paymentMethod,
      type: data.type || TransactionTypeEnum.EXPENSE,
      receiptUrl: file.path,
    };
  } catch (error) {
    console.error("RECEIPT SCAN ERROR:", error);

    return {
      error: "Receipt scanning service unavailable",
      details: error instanceof Error ? error.message : error,
    };
  }
};


export const scanTransactionHistoryService = async (
  file: Express.Multer.File | undefined
) => {
  if (!file) {
    throw new BadRequestException("No image uploaded");
  }

  try {
    if (!file.path) {
      throw new BadRequestException("Failed to upload image");
    }

    const supportedFormats = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!supportedFormats.includes(file.mimetype)) {
      throw new BadRequestException("Unsupported image format");
    }

    const responseData = await axios.get(file.path, {
      responseType: "arraybuffer",
      timeout: 30000,
    });

    const base64String = Buffer.from(responseData.data).toString("base64");

    if (!base64String) {
      throw new BadRequestException("Could not process image");
    }

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${Env.GROQ_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "qwen/qwen3.8-27b",
          messages: [
            {
              role: "system",
              content:
                "You are a financial transaction extraction assistant. Extract visible transactions accurately and never invent information.",
            },
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: transactionHistoryPrompt,
                },
                {
                  type: "image_url",
                  image_url: {
                    url: `data:${file.mimetype};base64,${base64String}`,
                  },
                },
              ],
            },
          ],
          temperature: 0,
          response_format: {
            type: "json_object",
          },
        }),
        signal: AbortSignal.timeout(60000),
      }
    );

    if (!response.ok) {
      const errorBody = await response.text();

      console.error(
        `Groq transaction history API error (${response.status}):`,
        errorBody
      );

      throw new Error("AI transaction extraction failed");
    }

    const result = await response.json();
    const content = result.choices?.[0]?.message?.content;

    if (!content || typeof content !== "string") {
      throw new Error("Invalid AI response");
    }

    const parsed = JSON.parse(
      content.replace(/```(?:json)?/gi, "").replace(/```/g, "").trim()
    );

    if (!Array.isArray(parsed.transactions)) {
      throw new Error("Invalid transaction list returned by AI");
    }

    const validTypes = ["INCOME", "EXPENSE"];

    const validPaymentMethods = [
      "CARD",
      "BANK_TRANSFER",
      "MOBILE_PAYMENT",
      "AUTO_DEBIT",
      "CASH",
      "OTHER",
    ];

    const transactions = parsed.transactions.map((tx: any) => {
      const validAmount =
        typeof tx.amount === "number" &&
        Number.isFinite(tx.amount) &&
        tx.amount > 0;

      const validDate =
        typeof tx.date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(tx.date) &&
        !Number.isNaN(Date.parse(`${tx.date}T00:00:00.000Z`)) &&
        new Date(`${tx.date}T00:00:00.000Z`)
          .toISOString()
          .startsWith(tx.date);

      const validType = validTypes.includes(tx.type);

      const validPaymentMethod =
        validPaymentMethods.includes(tx.paymentMethod);

      const needsReview =
        tx.needsReview === true ||
        !validAmount ||
        !validDate ||
        !validType ||
        !validPaymentMethod ||
        typeof tx.title !== "string" ||
        !tx.title.trim() ||
        typeof tx.category !== "string" ||
        !tx.category.trim();

      return {
        title:
          typeof tx.title === "string" ? tx.title.trim() : "",
        amount: validAmount ? tx.amount : 0,
        date: validDate ? tx.date : "",
        type: validType ? tx.type : "",
        category:
          typeof tx.category === "string" ? tx.category.trim() : "",
        paymentMethod: validPaymentMethod
          ? tx.paymentMethod
          : "OTHER",
        description:
          typeof tx.description === "string" ? tx.description : "",
        needsReview,
        reviewReason:
          typeof tx.reviewReason === "string"
            ? tx.reviewReason
            : needsReview
              ? "Please verify the extracted transaction details."
              : "",
      };
    });

    return { transactions };
  } catch (error) {
    console.error("TRANSACTION HISTORY SCAN ERROR:", error);

    throw new Error(
      error instanceof Error
        ? error.message
        : "Transaction history scanning failed"
    );
  }
};
