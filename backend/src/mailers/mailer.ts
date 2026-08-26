import { Resend } from "resend";
import { Env } from "../config/env.config";

type Params = {
  to: string | string[];
  subject: string;
  text: string;
  html: string;
  from?: string;
};

const resend = new Resend(Env.RESEND_API_KEY);

export const sendEmail = async ({
  to,
  from = `MyFinance <${Env.RESEND_MAILER_SENDER}>`,
  subject,
  text,
  html,
}: Params) => {
  try {
    console.log("📧 Starting email through Resend...");
    console.log("📧 Sending to:", to);

    const { data, error } = await resend.emails.send({
      from,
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