import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });

const WorkerEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  MONGODB_URI: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().min(1).default("mongodb://localhost:27017/pulseai_hub")
  ),
  CONFIG_DIR: z.string().optional(),
  HTTP_USER_AGENT: z
    .string()
    .min(5)
    .default("PulseAIHubBot/1.0 (+https://pulseaihub.local/bot; polite-aggregator)"),
  LOG_LEVEL: z.string().default("info"),

  // LLM config — provider & model IDs come strictly from environment variables
  LLM_PROVIDER: z.enum(["auto", "gemini", "anthropic", "openai-compatible"]).default("auto"),
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_CHEAP_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  GEMINI_SMART_MODEL: z.string().min(1).default("gemini-3.5-flash"),

  ANTHROPIC_API_KEY: z.string().optional().default(""),
  CHEAP_MODEL: z.string().min(1).default("claude-3-5-haiku-latest"),
  SMART_MODEL: z.string().min(1).default("claude-3-5-sonnet-latest"),

  OPENAI_API_KEY: z.string().optional().default(""),
  OPENAI_BASE_URL: z.string().optional().default(""),
  OPENAI_CHEAP_MODEL: z.string().optional().default(""),
  OPENAI_SMART_MODEL: z.string().optional().default(""),

  DAILY_LLM_BUDGET_USD: z.coerce.number().nonnegative().default(2.5),
  ALLOW_HEURISTIC_FALLBACK: z
    .string()
    .optional()
    .default("true")
    .transform((v) => v === "true"),

  // Pipeline thresholds
  MIN_RELEVANCE_SCORE: z.coerce.number().int().min(1).max(10).default(4),
  BREAKING_MIN_SCORE: z.coerce.number().int().min(1).max(10).default(8),
  FIRST_RUN_BACKFILL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  DEDUPE_SIMILARITY_THRESHOLD: z.coerce.number().min(0.3).max(0.99).default(0.62),

  // Schedules
  POLL_CRON_HOT: z.string().default("*/10 * * * *"),
  POLL_CRON_NORMAL: z.string().default("*/30 * * * *"),
  POLL_CRON_SLOW: z.string().default("0 */6 * * *"),
  DAILY_DIGEST_CRON: z.string().default("0 8 * * *"),
  WEEKLY_DIGEST_CRON: z.string().default("0 9 * * 0"),
  DIGEST_TIMEZONE: z.string().default("Asia/Kolkata"),

  // Notifications
  TELEGRAM_BOT_TOKEN: z.string().optional().default(""),
  TELEGRAM_CHAT_ID: z.string().optional().default(""),
  SMTP_HOST: z.string().optional().default(""),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .default("false")
    .transform((v) => v === "true"),
  SMTP_USER: z.string().optional().default(""),
  SMTP_PASS: z.string().optional().default(""),
  EMAIL_FROM: z.string().default("PulseAI Hub <digest@pulseaihub.local>"),
  EMAIL_TO: z.string().optional().default(""),

  // Optional API tokens
  GITHUB_TOKEN: z.string().optional().default(""),
  YOUTUBE_API_KEY: z.string().optional().default(""),
  PRODUCTHUNT_TOKEN: z.string().optional().default(""),
});

export type WorkerEnv = z.infer<typeof WorkerEnvSchema>;
export const env: WorkerEnv = WorkerEnvSchema.parse(process.env);
