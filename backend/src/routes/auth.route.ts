import { Router } from "express";
import {
  registerController,
  loginController,
  refreshTokenController,
  logoutController,
} from "../controllers/auth.controller";
import { googleAuthController } from "../controllers/googleAuthController";

const authRoutes = Router();

authRoutes.post("/register", registerController);
authRoutes.post("/login", loginController);
authRoutes.post("/google", googleAuthController);
authRoutes.post("/refresh-token", refreshTokenController);
authRoutes.post("/logout", logoutController);
export default authRoutes;