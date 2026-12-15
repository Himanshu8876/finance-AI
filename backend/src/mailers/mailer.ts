import { Env } from "../config/env.config";
import {
  getMissingGmailEmailConfiguration,
  hasAnyGmailOAuthConfiguration,
  hasGmailOAuthConfiguration,
} from "../config/google-mail.config";
import { getResendClient } from "../config/resend.config";
import {
  GmailAuthenticationError,
  sendGmailEmail,
} from "../services/email.service";

type Params = {
  to: string | string[];
  subject: string;
  text: string;
  html: string;
  from?: string;
};

const failure = (message: string) => ({
  success: false,
  error: { message },
});

const sendWithResend = async ({ to, from, subject, text, html }: Params) => {
  const resend = getResendClient();
  if (!resend) {
    return failure(
      "No email provider is configured. Configure Gmail OAuth or RESEND_API_KEY."
    );
  }

  try {
    console.log("📧 Starting email through Resend...");
    console.log("📧 Sending to:", to);

    const { data, error } = await resend.emails.send({
      from: from || `MyFinance <${Env.RESEND_MAILER_SENDER}>`,
      to: Array.isArray(to) ? to : [to],
      subject,
      text,
      html,
    });

    if (error) {
      console.error("❌ Resend error:", error);

      return {
        success: false,
        error,
      };
    }

    console.log("✅ Email sent successfully:", data?.id);

    return {
      success: true,
      messageId: data?.id,
    };
  } catch (error) {
    console.error("❌ Error sending email through Resend:", error);

    return {
      success: false,
      error,
    };
  }
};

export const sendEmail = async (params: Params) => {
  const gmailConfigured = hasGmailOAuthConfiguration();

  if (hasAnyGmailOAuthConfiguration() && !gmailConfigured) {
    return failure(
      `Gmail email configuration is incomplete: ${getMissingGmailEmailConfiguration().join(", ")}.`
    );
  }

  if (!gmailConfigured) {
    return sendWithResend(params);
  }

  try {
    const messageId = await sendGmailEmail(params);
    return {
      success: true,
      messageId: messageId || undefined,
    };
  } catch (error) {
    if (error instanceof GmailAuthenticationError) {
      return failure(error.message);
    }

    if (getResendClient()) {
      console.warn("Gmail delivery failed; attempting the configured Resend fallback.");
      return sendWithResend(params);
    }

    return failure(
      error instanceof Error
        ? error.message
        : "Gmail email delivery failed and no Resend fallback is configured."
    );
  }
};