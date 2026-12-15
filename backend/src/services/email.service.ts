import { google } from "googleapis";
import { Env } from "../config/env.config";
import { createGmailOAuthClient } from "../config/google-mail.config";

type GmailMessageParams = {
  to: string | string[];
  subject: string;
  text: string;
  html: string;
  from?: string;
};

export class GmailAuthenticationError extends Error {}

const base64UrlEncode = (value: string) =>
  Buffer.from(value, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const base64MimeEncode = (value: string) =>
  Buffer.from(value, "utf8")
    .toString("base64")
    .match(/.{1,76}/g)
    ?.join("\r\n") || "";

const encodeSubject = (subject: string) =>
  /^[\x20-\x7E]*$/.test(subject)
    ? subject
    : `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;

const validateHeaderValue = (value: string, label: string) => {
  if (/[\r\n]/.test(value)) {
    throw new Error(`Email ${label} must not contain line breaks.`);
  }
};

const createRawMessage = ({ to, subject, text, html, from }: GmailMessageParams) => {
  const recipients = Array.isArray(to) ? to : [to];
  if (!recipients.length || recipients.some((recipient) => !recipient.trim())) {
    throw new Error("At least one valid email recipient is required.");
  }
  recipients.forEach((recipient) =>
    validateHeaderValue(recipient, "recipient")
  );
  validateHeaderValue(subject, "subject");
  if (from) validateHeaderValue(from, "sender");

  const boundary = `myfinance_${Date.now().toString(36)}`;
  const headers = [
    `To: ${recipients.join(", ")}`,
    `Subject: ${encodeSubject(subject)}`,
    ...(from ? [`From: ${from}`] : []),
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  const body = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64MimeEncode(text),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64MimeEncode(html),
    `--${boundary}--`,
  ];

  return base64UrlEncode(`${headers.join("\r\n")}\r\n\r\n${body.join("\r\n")}`);
};

const isInvalidGrant = (error: unknown) => {
  if (!error || typeof error !== "object") return false;

  const candidate = error as {
    message?: string;
    response?: { data?: { error?: string } };
  };
  return (
    candidate.response?.data?.error === "invalid_grant" ||
    candidate.message?.includes("invalid_grant") === true
  );
};

export const sendGmailEmail = async (params: GmailMessageParams) => {
  if (!Env.GMAIL_REFRESH_TOKEN) {
    throw new GmailAuthenticationError(
      "Gmail refresh token is missing. Complete the protected Gmail OAuth setup and set GMAIL_REFRESH_TOKEN."
    );
  }

  const auth = createGmailOAuthClient();
  auth.setCredentials({ refresh_token: Env.GMAIL_REFRESH_TOKEN });
  const gmail = google.gmail({ version: "v1", auth });

  try {
    const response = await gmail.users.messages.send({
      userId: "me",
      requestBody: { raw: createRawMessage(params) },
    });

    return response.data.id;
  } catch (error) {
    if (isInvalidGrant(error)) {
      throw new GmailAuthenticationError(
        "Gmail refresh token is expired or revoked. Run the Gmail OAuth setup flow again and update GMAIL_REFRESH_TOKEN."
      );
    }

    throw new Error("Gmail API failed to send the email. Check Gmail API access and configuration.");
  }
};
