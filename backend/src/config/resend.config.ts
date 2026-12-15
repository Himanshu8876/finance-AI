import { Resend } from "resend";
import { Env } from "./env.config";

let resendClient: Resend | undefined;

export const getResendClient = () => {
  if (!Env.RESEND_API_KEY) return undefined;

  if (!resendClient) {
    resendClient = new Resend(Env.RESEND_API_KEY);
  }

  return resendClient;
};