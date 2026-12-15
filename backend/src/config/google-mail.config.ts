import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { google } from "googleapis";
import { Env } from "./env.config";

const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const pendingOAuthStates = new Map<string, number>();

export class GmailOAuthSetupError extends Error {}

const requireOAuthConfig = () => {
  const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REDIRECT_URI } = Env;
  if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET || !GMAIL_REDIRECT_URI) {
    const missing = [
      ["GMAIL_CLIENT_ID", GMAIL_CLIENT_ID],
      ["GMAIL_CLIENT_SECRET", GMAIL_CLIENT_SECRET],
      ["GMAIL_REDIRECT_URI", GMAIL_REDIRECT_URI],
    ]
      .filter(([, value]) => !value)
      .map(([name]) => name);
    throw new Error(`Gmail OAuth is missing configuration: ${missing.join(", ")}.`);
  }

  return {
    clientId: GMAIL_CLIENT_ID,
    clientSecret: GMAIL_CLIENT_SECRET,
    redirectUri: GMAIL_REDIRECT_URI,
  };
};

export const createGmailOAuthClient = () => {
  const { clientId, clientSecret, redirectUri } = requireOAuthConfig();
  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
};

const gmailEmailConfiguration = [
  ["GMAIL_CLIENT_ID", Env.GMAIL_CLIENT_ID],
  ["GMAIL_CLIENT_SECRET", Env.GMAIL_CLIENT_SECRET],
  ["GMAIL_REDIRECT_URI", Env.GMAIL_REDIRECT_URI],
  ["GMAIL_REFRESH_TOKEN", Env.GMAIL_REFRESH_TOKEN],
] as const;

export const hasGmailOAuthConfiguration = () =>
  gmailEmailConfiguration.every(([, value]) => Boolean(value));

export const hasAnyGmailOAuthConfiguration = () =>
  gmailEmailConfiguration.some(([, value]) => Boolean(value));

export const getMissingGmailEmailConfiguration = () =>
  gmailEmailConfiguration
    .filter(([, value]) => !value)
    .map(([name]) => name);

export const createGmailAuthorizationUrl = () => {
  const oauthClient = createGmailOAuthClient();
  const now = Date.now();

  for (const [state, expiresAt] of pendingOAuthStates) {
    if (expiresAt <= now) pendingOAuthStates.delete(state);
  }

  const state = randomBytes(32).toString("hex");
  pendingOAuthStates.set(state, now + OAUTH_STATE_TTL_MS);

  return oauthClient.generateAuthUrl({
    access_type: "offline",
    include_granted_scopes: true,
    prompt: "consent",
    scope: [GMAIL_SEND_SCOPE],
    state,
  });
};

export const consumeGmailOAuthState = (state: string) => {
  const expiresAt = pendingOAuthStates.get(state);
  pendingOAuthStates.delete(state);
  return typeof expiresAt === "number" && expiresAt > Date.now();
};

export const isGmailSetupSecretConfigured = () =>
  Boolean(Env.GMAIL_SETUP_SECRET && Env.GMAIL_SETUP_SECRET.length >= 32);

export const exchangeGmailAuthorizationCode = async (code: string) => {
  const oauthClient = createGmailOAuthClient();
  const { tokens } = await oauthClient.getToken(code);

  if (!tokens.refresh_token) {
    throw new GmailOAuthSetupError(
      "Google did not return a refresh token. Revoke this app's access from your Google Account and run setup again."
    );
  }

  return tokens.refresh_token;
};

export const isValidGmailSetupSecret = (providedSecret: string) => {
  const configuredSecret = Env.GMAIL_SETUP_SECRET;
  if (!configuredSecret || !isGmailSetupSecretConfigured()) return false;

  const providedHash = createHash("sha256").update(providedSecret).digest();
  const configuredHash = createHash("sha256")
    .update(configuredSecret)
    .digest();

  return timingSafeEqual(providedHash, configuredHash);
};
