const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.MONGO_URI ||= "mongodb://127.0.0.1:27017/test";
process.env.JWT_SECRET ||= "test-access-secret";
process.env.JWT_REFRESH_SECRET ||= "test-refresh-secret";
process.env.JWT_EXPIRES_IN ||= "30m";
process.env.JWT_REFRESH_EXPIRES_IN ||= "7d";
process.env.GEMINI_API_KEY ||= "test";
process.env.CLOUDINARY_CLOUD_NAME ||= "test";
process.env.CLOUDINARY_API_KEY ||= "test";
process.env.CLOUDINARY_API_SECRET ||= "test";
process.env.GOOGLE_CLIENT_ID ||= "test";
process.env.GOOGLE_CLIENT_SECRET ||= "test";
process.env.FRONTEND_ORIGIN ||= "localhost";

const {
  signJwtToken,
  signRefreshToken,
  verifyRefreshToken,
} = require("../src/utils/jwt");

test("access token expires 30 minutes after signing", () => {
  const before = Date.now();
  const { token, expiresAt } = signJwtToken({ userId: "user-1" });
  assert.ok(token);
  assert.ok(expiresAt >= before + 29 * 60 * 1000);
  assert.ok(expiresAt <= before + 31 * 60 * 1000);
});

test("refresh token carries version and can be verified", () => {
  const { token } = signRefreshToken({
    userId: "user-1",
    tokenVersion: 4,
  });
  const payload = verifyRefreshToken(token);
  assert.equal(payload.userId, "user-1");
  assert.equal(payload.tokenVersion, 4);
});

test("refresh token expires 7 days after signing", () => {
  const before = Date.now();
  const { expiresAt } = signRefreshToken({
    userId: "user-1",
    tokenVersion: 1,
  });
  assert.ok(expiresAt >= before + 6.9 * 24 * 60 * 60 * 1000);
  assert.ok(expiresAt <= before + 7.1 * 24 * 60 * 60 * 1000);
});
