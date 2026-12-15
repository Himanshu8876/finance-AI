import { Router } from "express";
import {
  gmailOAuthCallbackController,
  startGmailOAuthController,
} from "../controllers/email.controller";

const emailRoutes = Router();

emailRoutes.get("/google/auth", startGmailOAuthController);
emailRoutes.get("/google/callback", gmailOAuthCallbackController);

export default emailRoutes;
