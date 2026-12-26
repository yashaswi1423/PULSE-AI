import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });

const ApiEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).optional(),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().min(1).default("mongodb://localhost:27017/pulseai_hub")
  ),
  CRON_SECRET: z.string().optional().default(""),
  CONFIG_DIR: z.string().optional(),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  SUBMISSION_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(15),
  DAILY_LLM_BUDGET_USD: z.coerce.number().nonnegative().default(2.5),
  LLM_PROVIDER: z.string().optional().default("auto"),
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_CHEAP_MODEL: z.string().optional().default("gemini-2.5-flash-lite"),
  GEMINI_SMART_MODEL: z.string().optional().default("gemini-2.5-flash"),
  ANTHROPIC_API_KEY: z.string().optional().default(""),
  CHEAP_MODEL: z.string().optional().default("claude-3-5-haiku-latest"),
  SMART_MODEL: z.string().optional().default("claude-3-5-sonnet-latest"),
  OPENAI_API_KEY: z.string().optional().default(""),
  OPENAI_CHEAP_MODEL: z.string().optional().default(""),
  LOG_LEVEL: z.string().default("info"),
});

export type ApiEnv = z.infer<typeof ApiEnvSchema>;
export const env: ApiEnv = ApiEnvSchema.parse(process.env);
