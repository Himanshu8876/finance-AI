import { Request, Response } from "express";
import {
  consumeGmailOAuthState,
  createGmailAuthorizationUrl,
  exchangeGmailAuthorizationCode,
  GmailOAuthSetupError,
  isGmailSetupSecretConfigured,
  isValidGmailSetupSecret,
} from "../config/google-mail.config";
import { asyncHandler } from "../middlewares/asyncHandler.middlerware";

const queryString = (value: unknown) =>
  typeof value === "string" ? value : undefined;

export const startGmailOAuthController = asyncHandler(
  async (req: Request, res: Response) => {
    if (!isGmailSetupSecretConfigured()) {
      return res.status(503).json({
        message:
          "Gmail OAuth setup requires GMAIL_SETUP_SECRET to contain at least 32 characters",
      });
    }

    const setupSecret = req.get("x-gmail-setup-secret") || "";
    if (!isValidGmailSetupSecret(setupSecret)) {
      return res.status(401).json({ message: "Unauthorized Gmail setup request" });
    }

    try {
      const authorizationUrl = createGmailAuthorizationUrl();
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json({ authorizationUrl });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Gmail OAuth is not configured.";
      return res.status(503).json({ message });
    }
  }
);

export const gmailOAuthCallbackController = asyncHandler(
  async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    const state = queryString(req.query.state);
    const code = queryString(req.query.code);
    const providerError = queryString(req.query.error);

    if (!state || !consumeGmailOAuthState(state)) {
      return res.status(400).json({ message: "Invalid or expired OAuth state" });
    }
    if (providerError) {
      return res.status(400).json({ message: "Google OAuth authorization was denied" });
    }
    if (!code) {
      return res.status(400).json({ message: "Authorization code is missing" });
    }

    try {
      const refreshToken = await exchangeGmailAuthorizationCode(code);
      return res.status(200).json({
        message:
          "Gmail authorization complete. Store this refresh token as GMAIL_REFRESH_TOKEN; it will not be shown again.",
        refreshToken,
      });
    } catch (error) {
      if (error instanceof GmailOAuthSetupError) {
        return res.status(400).json({ message: error.message });
      }
      return res.status(502).json({
        message:
          "Google OAuth token exchange failed. Check Gmail OAuth configuration and try setup again.",
      });
    }
  }
);
