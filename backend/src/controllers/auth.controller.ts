import { Request, Response } from "express";
import { HTTPSTATUS } from "../config/http.config";
import { asyncHandler } from "../middlewares/asyncHandler.middlerware";
import { registerService,loginService } from "../services/auth.service";
import { loginSchema, registerSchema } from "../validators/auth.validator";
import UserModel from "../models/user.model";
import { signJwtToken, signRefreshToken, verifyRefreshToken } from "../utils/jwt";
import { Env } from "../config/env.config";
import ReportSettingModel from "../models/report-setting.model";
import { UnauthorizedException } from "../utils/app-error";

const REFRESH_COOKIE_NAME = "finance_refresh_token";

const setRefreshCookie = (res: Response, token: string, expiresAt: number) => {
  const isProduction = Env.NODE_ENV === "production";
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    path: "/api/auth",
    expires: new Date(expiresAt),
  });
};

const clearRefreshCookie = (res: Response) => {
  const isProduction = Env.NODE_ENV === "production";
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    path: "/api/auth",
  });
};

const getCookie = (req: Request, name: string) => {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return undefined;

  return cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .map((cookie) => cookie.split("="))
    .find(([key]) => key === name)?.[1];
};


export const registerController = asyncHandler(
  async (req: Request, res: Response) => {
    const body = registerSchema.parse(req.body);

    const result = await registerService(body);

    return res.status(HTTPSTATUS.CREATED).json({
      message: "User registered successfully",
      data: result,
    });
  }
);

export const loginController = asyncHandler(
  async (req: Request, res: Response) => {
    const body = loginSchema.parse({
      ...req.body,
    });
    const { user, accessToken, expiresAt, reportSetting } =
      await loginService(body);
    const { token: refreshToken, expiresAt: refreshExpiresAt } =
      signRefreshToken({
        userId: user.id,
        tokenVersion: user.refreshTokenVersion,
      });
    setRefreshCookie(res, refreshToken, refreshExpiresAt);

    return res.status(HTTPSTATUS.OK).json({
      message: "User logged in successfully",
      user,
      accessToken,
      expiresAt,
      reportSetting,
    });
  }
);

export const refreshTokenController = asyncHandler(
  async (req: Request, res: Response) => {
    const refreshToken = getCookie(req, REFRESH_COOKIE_NAME);
    if (!refreshToken) {
      throw new UnauthorizedException("Refresh session expired");
    }

    let payload;
    try {
      payload = verifyRefreshToken(refreshToken);
    } catch {
      clearRefreshCookie(res);
      throw new UnauthorizedException("Refresh session expired");
    }

    const user = await UserModel.findById(payload.userId);
    if (!user || user.refreshTokenVersion !== payload.tokenVersion) {
      clearRefreshCookie(res);
      throw new UnauthorizedException("Refresh session expired");
    }

    user.refreshTokenVersion += 1;
    await user.save();

    const { token: accessToken, expiresAt } = signJwtToken({
      userId: user.id,
    });
    const { token: rotatedRefreshToken, expiresAt: refreshExpiresAt } =
      signRefreshToken({
        userId: user.id,
        tokenVersion: user.refreshTokenVersion,
      });
    setRefreshCookie(res, rotatedRefreshToken, refreshExpiresAt);

    const reportSetting = await ReportSettingModel.findOne(
      { userId: user.id },
      { _id: 1, frequency: 1, isEnabled: 1 }
    ).lean();

    return res.status(HTTPSTATUS.OK).json({
      accessToken,
      expiresAt,
      user: user.omitPassword(),
      reportSetting,
    });
  }
);

export const logoutController = asyncHandler(
  async (req: Request, res: Response) => {
    const refreshToken = getCookie(req, REFRESH_COOKIE_NAME);
    if (refreshToken) {
      try {
        const payload = verifyRefreshToken(refreshToken);
        await UserModel.findByIdAndUpdate(payload.userId, {
          $inc: { refreshTokenVersion: 1 },
        });
      } catch {
        // Invalid or expired refresh cookies are cleared below.
      }
    }
    clearRefreshCookie(res);
    return res.status(HTTPSTATUS.OK).json({ message: "Logged out successfully" });
  }
);
