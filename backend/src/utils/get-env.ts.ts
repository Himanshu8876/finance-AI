// src/utils/get-env.ts
import { existsSync } from "fs";
import { resolve } from "path";
import dotenv from "dotenv";

const envFiles = [
  process.env.DOTENV_CONFIG_PATH,
  resolve(__dirname, "../../.env"),
  resolve(__dirname, "../../src/.env"),
].filter((filePath): filePath is string => Boolean(filePath));

for (const envFile of envFiles) {
  if (existsSync(envFile)) {
    dotenv.config({ path: envFile });
  }
}

export const getEnv = (key: string, defaultValue?: string): string => {
  const value = process.env[key] || defaultValue;
  if (!value) {
    throw new Error(`Environment variable ${key} is not set`);
  }
  return value;
};
