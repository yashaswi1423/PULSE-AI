import pino from "pino";
import { env } from "./env.js";

export const logger = pino({
  name: "pulseai-api",
  level: env.LOG_LEVEL,
});
