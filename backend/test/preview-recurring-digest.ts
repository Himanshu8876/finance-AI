
import { sendEmail } from "../src/mailers/mailer";
import { createRecurringDigestDispatcher } from "../src/services/recurring-digest.service";

const recipient = process.env.RECURRING_DIGEST_TEST_EMAIL;

if (!recipient) {
  throw new Error("RECURRING_DIGEST_TEST_EMAIL is not configured.");
}

const userId = "test-user-001";

const records = [
  {
    _id: "test-transaction-001",
    userId: { toString: () => userId },
    runDate: new Date().toISOString().slice(0, 10),
    transaction: {
      title: "Electricity Bill",
      type: "EXPENSE",
      amount: 1500,
      category: "Bills",
      date: new Date(),
      paymentMethod: "UPI",
    },
  },
  {
    _id: "test-transaction-002",
    userId: { toString: () => userId },
    runDate: new Date().toISOString().slice(0, 10),
    transaction: {
      title: "Monthly Salary",
      type: "INCOME",
      amount: 75000,
      category: "Salary",
      date: new Date(),
      paymentMethod: "BANK_TRANSFER",
    },
  },
];

const dispatch = createRecurringDigestDispatcher({
  findPending: async () => records,

  claimRecords: async (ids) => ids,

  findUser: async () => ({
    name: "Himanshu",
    email: recipient,
  }),

  send: async (params) => {
    const result = await sendEmail(params);

    if ("error" in result) {
  console.error("ACTUAL EMAIL PROVIDER ERROR:", result.error);

  return {
    success: false,
    error: result.error,
  };
}

    return {
      success: true,
      messageId: "messageId" in result ? result.messageId : undefined,
    };
  },

  markSent: async (_ids, messageId) => {
    console.log("Test email sent. Message ID:", messageId);
  },

  markFailed: async (_ids, _token, message) => {
    console.error("Test email failed:", message);
  },
});

dispatch()
  .then((result) => {
    console.log("Preview result:", result);
  })
  .catch((error) => {
    console.error("Preview failed:", error);
    process.exitCode = 1;
  });
