
const assert = require("node:assert/strict");
const { test } = require("node:test");

const {
  createRecurringDigestDispatcher,
} = require("../src/services/recurring-digest.service");

const createRecord = ({
  id,
  userId,
  runDate = "2026-12-24",
  title = "Electricity Bill",
  amount = 1500,
}) => ({
  _id: id,
  userId: {
    toString: () => userId,
  },
  runDate,
  transaction: {
    title,
    type: "expense",
    amount,
    category: "Bills",
    date: new Date("2026-12-24"),
    paymentMethod: "UPI",
  },
});

const createDependencies = (records, options = {}) => {
  const calls = {
    emails: [],
    sent: [],
    failed: [],
    users: [],
    claims: [],
  };

  const dependencies = {
    findPending: async () => records,

    claimRecords: async (ids, token, now, expiresAt) => {
      calls.claims.push({ ids, token, now, expiresAt });

      if (options.claimResult === false) return [];

      return ids;
    },

    findUser: async (userId) => {
      calls.users.push(userId.toString());

      return {
        name: `User ${userId}`,
        email: `${userId}@example.com`,
      };
    },

    send: async (params) => {
      calls.emails.push(params);

      return options.sendResult || {
        success: true,
        messageId: "test-message-id",
      };
    },

    markSent: async (ids, token, messageId) => {
      calls.sent.push({ ids, token, messageId });
    },

    markFailed: async (ids, token, message) => {
      calls.failed.push({ ids, token, message });
    },
  };

  return { dependencies, calls };
};

test("multiple recurring transactions for one user send one email", async () => {
  const records = [
    createRecord({ id: "tx1", userId: "user1" }),
    createRecord({
      id: "tx2",
      userId: "user1",
      title: "Internet Bill",
      amount: 800,
    }),
  ];

  const { dependencies, calls } = createDependencies(records);
  const dispatch = createRecurringDigestDispatcher(dependencies);

  const result = await dispatch();

  assert.deepEqual(result, { sent: 1, failed: 0 });
  assert.equal(calls.emails.length, 1);
  assert.equal(calls.claims.length, 1);
  assert.equal(calls.sent.length, 1);
  assert.equal(calls.sent[0].ids.length, 2);
  assert.equal(calls.sent[0].messageId, "test-message-id");
  assert.equal(calls.sent[0].token, calls.claims[0].token);

  assert.match(calls.emails[0].text, /Electricity Bill/);
  assert.match(calls.emails[0].text, /Internet Bill/);
});

test("different users receive separate emails", async () => {
  const records = [
    createRecord({ id: "tx1", userId: "user1" }),
    createRecord({ id: "tx2", userId: "user2" }),
  ];

  const { dependencies, calls } = createDependencies(records);
  const dispatch = createRecurringDigestDispatcher(dependencies);

  const result = await dispatch();

  assert.deepEqual(result, { sent: 2, failed: 0 });
  assert.equal(calls.emails.length, 2);
  assert.equal(calls.sent.length, 2);
});

test("successful email marks records as sent", async () => {
  const records = [
    createRecord({ id: "tx1", userId: "user1" }),
  ];

  const { dependencies, calls } = createDependencies(records);
  const dispatch = createRecurringDigestDispatcher(dependencies);

  const result = await dispatch();

  assert.deepEqual(result, { sent: 1, failed: 0 });
  assert.equal(calls.sent.length, 1);
  assert.equal(calls.failed.length, 0);
});

test("failed email releases records for retry", async () => {
  const records = [
    createRecord({ id: "tx1", userId: "user1" }),
  ];

  const { dependencies, calls } = createDependencies(records, {
    sendResult: {
      success: false,
      error: "Simulated email failure",
    },
  });

  const dispatch = createRecurringDigestDispatcher(dependencies);
  const result = await dispatch();

  assert.deepEqual(result, { sent: 0, failed: 1 });
  assert.equal(calls.emails.length, 1);
  assert.equal(calls.sent.length, 0);
  assert.equal(calls.failed.length, 1);
  assert.match(calls.failed[0].message, /Failed to send/);
  assert.equal(calls.failed[0].token, calls.claims[0].token);
});

test("does not send email when records cannot be claimed", async () => {
  const records = [
    createRecord({ id: "tx1", userId: "user1" }),
  ];

  const { dependencies, calls } = createDependencies(records, {
    claimResult: false,
  });

  const dispatch = createRecurringDigestDispatcher(dependencies);
  const result = await dispatch();

  assert.deepEqual(result, { sent: 0, failed: 0 });
  assert.equal(calls.claims.length, 1);
  assert.equal(calls.emails.length, 0);
  assert.equal(calls.sent.length, 0);
  assert.equal(calls.failed.length, 0);
});

test("no pending records means no email is sent", async () => {
  const { dependencies, calls } = createDependencies([]);

  const dispatch = createRecurringDigestDispatcher(dependencies);
  const result = await dispatch();

  assert.deepEqual(result, { sent: 0, failed: 0 });
  assert.equal(calls.emails.length, 0);
  assert.equal(calls.claims.length, 0);
});
