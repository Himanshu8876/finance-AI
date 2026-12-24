
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { test, before, after } = require("node:test");
const { MongoMemoryServer } = require("mongodb-memory-server");

const RecurringEmailOutbox =
  require("../src/models/recurring-email-outbox.model").default;

let mongoServer;

before(async () => {
  mongoServer = await MongoMemoryServer.create();

  await mongoose.connect(mongoServer.getUri(), {
    dbName: "recurring_digest_test",
  });
});

after(async () => {
  await mongoose.disconnect();

  if (mongoServer) {
    await mongoServer.stop();
  }
});

const createRecord = async (overrides = {}) => {
  return RecurringEmailOutbox.create({
    userId: new mongoose.Types.ObjectId(),
    transactionId: new mongoose.Types.ObjectId(),
    runDate: "2026-12-24",
    transaction: {
      title: "Electricity Bill",
      type: "expense",
      amount: 1500,
      category: "Bills",
      date: new Date(),
      paymentMethod: "UPI",
    },
    status: "pending",
    ...overrides,
  });
};

const claimRecords = async (ids, token, now, expiresAt) => {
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
};

test("only one concurrent worker claims the same digest", async () => {
  const record = await createRecord();
  const ids = [record._id];

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 600000);

  const [workerA, workerB] = await Promise.all([
    claimRecords(ids, "worker-A", now, expiresAt),
    claimRecords(ids, "worker-B", now, expiresAt),
  ]);

  const successfulClaims = [workerA, workerB].filter(
    (result) => result.length === 1
  );

  assert.equal(successfulClaims.length, 1);

  const saved = await RecurringEmailOutbox.findById(record._id);

  assert.equal(saved.status, "processing");
  assert.ok(
    ["worker-A", "worker-B"].includes(saved.processingToken)
  );
});

test("expired processing claim can be recovered", async () => {
  const expiredDate = new Date(Date.now() - 60000);

  const record = await createRecord({
    status: "processing",
    processingToken: "old-worker",
    processingUntil: expiredDate,
  });

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 600000);

  const claimed = await claimRecords(
    [record._id],
    "new-worker",
    now,
    expiresAt
  );

  assert.equal(claimed.length, 1);

  const saved = await RecurringEmailOutbox.findById(record._id);

  assert.equal(saved.status, "processing");
  assert.equal(saved.processingToken, "new-worker");
  assert.equal(saved.attempts, 1);
});

test("active processing claim cannot be stolen", async () => {
  const futureDate = new Date(Date.now() + 600000);

  const record = await createRecord({
    status: "processing",
    processingToken: "active-worker",
    processingUntil: futureDate,
  });

  const now = new Date();

  const claimed = await claimRecords(
    [record._id],
    "new-worker",
    now,
    new Date(now.getTime() + 600000)
  );

  assert.equal(claimed.length, 0);

  const saved = await RecurringEmailOutbox.findById(record._id);

  assert.equal(saved.processingToken, "active-worker");
});

test("previous worker cannot mark another worker's claim as sent", async () => {
  const record = await createRecord({
    status: "processing",
    processingToken: "new-worker",
    processingUntil: new Date(Date.now() + 600000),
  });

  await RecurringEmailOutbox.updateMany(
    {
      _id: { $in: [record._id] },
      status: "processing",
      processingToken: "old-worker",
    },
    {
      $set: {
        status: "sent",
        sentAt: new Date(),
      },
    }
  );

  const saved = await RecurringEmailOutbox.findById(record._id);

  assert.equal(saved.status, "processing");
  assert.equal(saved.processingToken, "new-worker");
});

test("failed email claim can be released and retried", async () => {
  const record = await createRecord({
    status: "processing",
    processingToken: "worker-A",
    processingUntil: new Date(Date.now() + 600000),
  });

  await RecurringEmailOutbox.updateMany(
    {
      _id: { $in: [record._id] },
      status: "processing",
      processingToken: "worker-A",
    },
    {
      $set: {
        status: "pending",
        lastError: "Simulated email failure",
      },
      $unset: {
        processingToken: "",
        processingUntil: "",
      },
    }
  );

  const saved = await RecurringEmailOutbox.findById(record._id);

  assert.equal(saved.status, "pending");
  assert.equal(saved.lastError, "Simulated email failure");

  const now = new Date();

  const retry = await claimRecords(
    [record._id],
    "worker-B",
    now,
    new Date(now.getTime() + 600000)
  );

  assert.equal(retry.length, 1);
});
