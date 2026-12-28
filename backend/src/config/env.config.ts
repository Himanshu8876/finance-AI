import { getEnv } from "../utils/get-env.ts";

const envConfig = () => ({
  NODE_ENV: getEnv("NODE_ENV", "development"),

  PORT: getEnv("PORT", "8000"),
  BASE_PATH: getEnv("BASE_PATH", "/api"),

  MONGO_URI: getEnv("MONGO_URI"),

  JWT_SECRET: getEnv("JWT_SECRET"),
  JWT_EXPIRES_IN: getEnv("JWT_EXPIRES_IN", "30m") as string,

  JWT_REFRESH_SECRET: getEnv("JWT_REFRESH_SECRET"),
  JWT_REFRESH_EXPIRES_IN: getEnv("JWT_REFRESH_EXPIRES_IN", "7d") as string,

  GEMINI_API_KEY: getEnv("GEMINI_API_KEY"),

  CLOUDINARY_CLOUD_NAME: getEnv("CLOUDINARY_CLOUD_NAME"),
  CLOUDINARY_API_KEY: getEnv("CLOUDINARY_API_KEY"),
  CLOUDINARY_API_SECRET: getEnv("CLOUDINARY_API_SECRET"),

  GROQ_API_KEY: getEnv("GROQ_API_KEY"),
  RESEND_API_KEY: process.env.RESEND_API_KEY || undefined,
  RESEND_MAILER_SENDER: getEnv(
    "RESEND_MAILER_SENDER",
    "onboarding@resend.dev"
  ),

  FRONTEND_ORIGIN: getEnv("FRONTEND_ORIGIN", "localhost"),

  GOOGLE_CLIENT_ID: getEnv("GOOGLE_CLIENT_ID"),
  GOOGLE_CLIENT_SECRET: getEnv("GOOGLE_CLIENT_SECRET"),

  GMAIL_CLIENT_ID: process.env.GMAIL_CLIENT_ID || undefined,
  GMAIL_CLIENT_SECRET: process.env.GMAIL_CLIENT_SECRET || undefined,
  GMAIL_REDIRECT_URI: process.env.GMAIL_REDIRECT_URI || undefined,
  GMAIL_REFRESH_TOKEN: process.env.GMAIL_REFRESH_TOKEN || undefined,
  GMAIL_SETUP_SECRET: process.env.GMAIL_SETUP_SECRET || undefined,
});

export const Env = envConfig();