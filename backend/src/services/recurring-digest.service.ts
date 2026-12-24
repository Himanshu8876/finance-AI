
import { randomUUID } from "crypto";
import RecurringEmailOutbox from "../models/recurring-email-outbox.model";
import UserModel from "../models/user.model";
import { sendEmail } from "../mailers/mailer";
import { formatCurrency } from "../utils/format-currency";

const CLAIM_DURATION_MS = 10 * 60 * 1000;

type DigestTransaction = {
  title: string;
  type: string;
  amount: number;
  category: string;
  date: Date;
  paymentMethod: string;
  description?: string;
};

type DigestRecord = {
  _id: unknown;
  userId: {
    toString(): string;
  };
  runDate: string;
  transaction: DigestTransaction;
};

type DigestEmailResult =
  | { success: true; messageId?: string }
  | { success: false; error?: unknown };

type DigestDependencies = {
  findPending: () => Promise<DigestRecord[]>;
  claimRecords: (
    ids: unknown[],
    token: string,
    now: Date,
    expiresAt: Date
  ) => Promise<unknown[]>;
  findUser: (
    userId: unknown
  ) => Promise<{ name?: string; email?: string } | null>;
  send: (params: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }) => Promise<DigestEmailResult>;
  markSent: (
    ids: unknown[],
    token: string,
    messageId?: string
  ) => Promise<void>;
  markFailed: (
    ids: unknown[],
    token: string,
    message: string
  ) => Promise<void>;
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[char];
  });

const defaultDependencies: DigestDependencies = {
  findPending: async () => {
    const records = await RecurringEmailOutbox.find({
      $or: [
        { status: "pending" },
        {
          status: "processing",
          processingUntil: { $lte: new Date() },
        },
      ],
    })
      .sort({ runDate: 1, userId: 1 })
      .lean();

    return records as unknown as DigestRecord[];
  },

  claimRecords: async (ids, token, now, expiresAt) => {
    const result = await RecurringEmailOutbox.updateMany(
      {
        _id: { $in: ids },
        $or: [
          { status: "pending" },
          {
            status: "processing",
            processingUntil: { $lte: now },
          },
        ],
      },
      {
        $set: {
          status: "processing",
          processingToken: token,
          processingUntil: expiresAt,
        },
        $inc: { attempts: 1 },
      }
    );

    if (result.modifiedCount !== ids.length) {
      // Release only records claimed by this worker.
      await RecurringEmailOutbox.updateMany(
        {
          _id: { $in: ids },
          status: "processing",
          processingToken: token,
        },
        {
          $set: { status: "pending" },
          $unset: {
            processingToken: "",
            processingUntil: "",
          },
        }
      );

      return [];
    }

    return ids;
  },

  findUser: async (userId) => {
    const user = await UserModel.findById(userId).select("name email");

    if (!user) return null;

    return {
      name: user.name,
      email: user.email,
    };
  },

  send: async (params) => {
    const result = await sendEmail(params);

    if ("error" in result) {
      return {
        success: false,
        error: result.error,
      };
    }

    return {
      success: true,
      messageId:
        "messageId" in result ? result.messageId : undefined,
    };
  },

  markSent: async (ids, token, messageId) => {
    const result = await RecurringEmailOutbox.updateMany(
      {
        _id: { $in: ids },
        status: "processing",
        processingToken: token,
      },
      {
        $set: {
          status: "sent",
          messageId,
          sentAt: new Date(),
        },
        $unset: {
          lastError: "",
          processingToken: "",
          processingUntil: "",
        },
      }
    );

    if (result.modifiedCount !== ids.length) {
      throw new Error("Lost ownership while marking digest as sent.");
    }
  },

  markFailed: async (ids, token, message) => {
    await RecurringEmailOutbox.updateMany(
      {
        _id: { $in: ids },
        status: "processing",
        processingToken: token,
      },
      {
        $set: {
          status: "pending",
          lastError: message,
        },
        $unset: {
          processingToken: "",
          processingUntil: "",
        },
      }
    );
  },
};

export const createRecurringDigestDispatcher = (
  dependencies: DigestDependencies
) => {
  return async () => {
    const pendingRecords = await dependencies.findPending();

    if (!pendingRecords.length) {
      console.log("No pending recurring email digests.");
      return { sent: 0, failed: 0 };
    }

    const groups = new Map<string, DigestRecord[]>();

    for (const record of pendingRecords) {
      const key = `${record.userId.toString()}_${record.runDate}`;
      const existing = groups.get(key) || [];

      existing.push(record);
      groups.set(key, existing);
    }

    let sent = 0;
    let failed = 0;

    for (const records of groups.values()) {
      const userId = records[0].userId;
      const runDate = records[0].runDate;
      const ids = records.map((record) => record._id);
      const token = randomUUID();

      const now = new Date();
      const expiresAt = new Date(
        now.getTime() + CLAIM_DURATION_MS
      );

      let claimedIds: unknown[] = [];

      try {
        claimedIds = await dependencies.claimRecords(
          ids,
          token,
          now,
          expiresAt
        );

        if (claimedIds.length !== ids.length) {
          console.log(`Digest claim skipped for user ${userId}.`);
          continue;
        }

        const user = await dependencies.findUser(userId);

        if (!user?.email) {
          throw new Error("User or user email not found.");
        }

        const transactions = records.map(
          (record) => record.transaction
        );

        // Calculate income and expense totals.
        const totalIncome = transactions
          .filter(
            (transaction) =>
              transaction.type.toUpperCase() === "INCOME"
          )
          .reduce(
            (sum, transaction) => sum + transaction.amount,
            0
          );

        const totalExpense = transactions
          .filter(
            (transaction) =>
              transaction.type.toUpperCase() === "EXPENSE"
          )
          .reduce(
            (sum, transaction) => sum + transaction.amount,
            0
          );

        // Build transaction rows.
        const transactionRows = transactions
          .map((transaction) => {
            const isIncome =
              transaction.type.toUpperCase() === "INCOME";

            return `
              <tr>
                <td style="
                  padding:16px 12px;
                  border-bottom:1px solid #edf0f5;
                ">
                  <div style="
                    font-size:14px;
                    font-weight:600;
                    color:#172033;
                  ">
                    ${escapeHtml(transaction.title)}
                  </div>

                  <div style="
                    font-size:12px;
                    color:#8490a3;
                    margin-top:5px;
                  ">
                    ${escapeHtml(transaction.category)}
                  </div>
                </td>

                <td style="
                  padding:16px 12px;
                  border-bottom:1px solid #edf0f5;
                ">
                  <span style="
                    display:inline-block;
                    padding:5px 9px;
                    border-radius:20px;
                    background:${isIncome ? "#e8f8ef" : "#fff0ed"};
                    color:${isIncome ? "#16834b" : "#d34c40"};
                    font-size:11px;
                    font-weight:700;
                  ">
                    ${isIncome ? "INCOME" : "EXPENSE"}
                  </span>
                </td>

                <td style="
                  padding:16px 12px;
                  border-bottom:1px solid #edf0f5;
                  text-align:right;
                  white-space:nowrap;
                ">
                  <span style="
                    font-size:14px;
                    font-weight:700;
                    color:#172033;
                  ">
                    ${escapeHtml(formatCurrency(transaction.amount))}
                  </span>
                </td>
              </tr>
            `;
          })
          .join("");

        // Plain-text email fallback.
        const text = [
          `Hi ${user.name || "there"},`,
          "",
          "Your recurring transactions have been added successfully.",
          "",
          `Total income: ${formatCurrency(totalIncome)}`,
          `Total expenses: ${formatCurrency(totalExpense)}`,
          "",
          "Transaction details:",
          ...transactions.map(
            (transaction) =>
              `${transaction.title} | ${transaction.type} | ${transaction.category} | ${formatCurrency(transaction.amount)}`
          ),
          "",
          `Total transactions: ${transactions.length}`,
          `Processing date: ${runDate}`,
          "",
          "Regards,",
          "MyFinance Team",
        ].join("\n");

        // Professional HTML email template.
        const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Recurring Transactions Summary</title>
</head>

<body style="
  margin:0;
  padding:0;
  background-color:#f3f6fb;
  font-family:Arial,Helvetica,sans-serif;
  color:#172033;
">

<table
  role="presentation"
  width="100%"
  cellpadding="0"
  cellspacing="0"
  style="background-color:#f3f6fb;padding:35px 12px;"
>
  <tr>
    <td align="center">

      <table
        role="presentation"
        width="100%"
        cellpadding="0"
        cellspacing="0"
        style="
          max-width:620px;
          background:#ffffff;
          border-radius:14px;
          overflow:hidden;
        "
      >

        <!-- Header -->
        <tr>
          <td style="
            background:#172554;
            padding:28px 32px;
          ">
            <div style="
              font-size:23px;
              font-weight:700;
              color:#ffffff;
            ">
              MyFinance
            </div>

            <div style="
              font-size:12px;
              color:#c7d2fe;
              margin-top:6px;
              letter-spacing:1px;
            ">
              YOUR PERSONAL FINANCE COMPANION
            </div>
          </td>
        </tr>

        <!-- Main content -->
        <tr>
          <td style="padding:32px;">

            <div style="
              font-size:22px;
              line-height:30px;
              font-weight:700;
              color:#172033;
            ">
              Recurring transactions completed
            </div>

            <p style="
              font-size:14px;
              line-height:23px;
              color:#64748b;
              margin:12px 0 24px;
            ">
              Hi ${escapeHtml(user.name || "there")},
              <br><br>
              Your scheduled recurring transactions have been
              successfully added to your MyFinance account.
            </p>

            <!-- Summary cards -->
            <table
              role="presentation"
              width="100%"
              cellpadding="0"
              cellspacing="0"
            >
              <tr>
                <td
                  width="50%"
                  valign="top"
                  style="
                    padding:16px;
                    background:#f0fdf4;
                    border-radius:9px;
                  "
                >
                  <div style="
                    font-size:12px;
                    color:#15803d;
                  ">
                    Total income
                  </div>

                  <div style="
                    font-size:19px;
                    font-weight:700;
                    color:#166534;
                    margin-top:7px;
                  ">
                    ${escapeHtml(formatCurrency(totalIncome))}
                  </div>
                </td>

                <td width="12" style="font-size:0;">&nbsp;</td>

                <td
                  width="50%"
                  valign="top"
                  style="
                    padding:16px;
                    background:#fff7ed;
                    border-radius:9px;
                  "
                >
                  <div style="
                    font-size:12px;
                    color:#c2410c;
                  ">
                    Total expenses
                  </div>

                  <div style="
                    font-size:19px;
                    font-weight:700;
                    color:#c2410c;
                    margin-top:7px;
                  ">
                    ${escapeHtml(formatCurrency(totalExpense))}
                  </div>
                </td>
              </tr>
            </table>

            <!-- Transaction heading -->
            <div style="
              font-size:16px;
              font-weight:700;
              color:#172033;
              margin:30px 0 14px;
            ">
              Transaction details
            </div>

            <!-- Transactions table -->
            <table
              role="presentation"
              width="100%"
              cellpadding="0"
              cellspacing="0"
              style="border-collapse:collapse;"
            >
              <thead>
                <tr style="background:#f8fafc;">
                  <th
                    align="left"
                    style="
                      padding:12px;
                      font-size:11px;
                      color:#64748b;
                      text-transform:uppercase;
                    "
                  >
                    Transaction
                  </th>

                  <th
                    align="left"
                    style="
                      padding:12px;
                      font-size:11px;
                      color:#64748b;
                      text-transform:uppercase;
                    "
                  >
                    Type
                  </th>

                  <th
                    align="right"
                    style="
                      padding:12px;
                      font-size:11px;
                      color:#64748b;
                      text-transform:uppercase;
                    "
                  >
                    Amount
                  </th>
                </tr>
              </thead>

              <tbody>
                ${transactionRows}
              </tbody>
            </table>

            <!-- Total count -->
            <div style="
              margin-top:22px;
              padding:16px;
              background:#f8fafc;
              border-radius:9px;
              font-size:14px;
              line-height:21px;
              color:#475569;
            ">
              <strong style="color:#172033;">
                ${transactions.length}
              </strong>
              recurring transaction(s) added successfully.
            </div>

            <p style="
              font-size:12px;
              color:#94a3b8;
              margin-top:24px;
            ">
              Processing date: ${escapeHtml(runDate)}
            </p>

            <p style="
              font-size:14px;
              line-height:22px;
              color:#475569;
              margin-top:26px;
            ">
              Thank you for using MyFinance.
              <br>
              <strong style="color:#172033;">
                MyFinance Team
              </strong>
            </p>

          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="
            padding:22px 32px;
            background:#f8fafc;
            border-top:1px solid #edf0f5;
            text-align:center;
          ">
            <div style="
              font-size:12px;
              line-height:19px;
              color:#64748b;
            ">
              This is an automated notification from MyFinance.
            </div>

            <div style="
              font-size:11px;
              color:#94a3b8;
              margin-top:8px;
            ">
              &copy; ${new Date().getFullYear()} MyFinance.
              All rights reserved.
            </div>
          </td>
        </tr>

      </table>

    </td>
  </tr>
</table>

</body>
</html>
`;

        const result = await dependencies.send({
          to: user.email,
          subject: `Your Recurring Transactions Summary - ${runDate}`,
          text,
          html,
        });

        if (!result.success) {
          const errorDetail =
            result.error instanceof Error
              ? result.error.message
              : typeof result.error === "string"
                ? result.error
                : result.error
                  ? JSON.stringify(result.error)
                  : "Unknown email provider error";

          throw new Error(
            `Failed to send recurring digest: ${errorDetail}`
          );
        }

        await dependencies.markSent(ids, token, result.messageId);

        sent++;

        console.log(`Recurring digest sent to ${user.email}`);
      } catch (error) {
        failed++;

        const message =
          error instanceof Error
            ? error.message
            : "Unknown email error";

        if (claimedIds.length === ids.length) {
          try {
            await dependencies.markFailed(ids, token, message);
          } catch (updateError) {
            console.error(
              "Could not release digest claim:",
              updateError
            );
          }
        }

        console.error(
          `Failed recurring digest for user ${userId}:`,
          message
        );
      }
    }

    console.log(
      `Recurring digests sent: ${sent}, failed: ${failed}`
    );

    return { sent, failed };
  };
};

export const dispatchPendingRecurringDigests =
  createRecurringDigestDispatcher(defaultDependencies);
