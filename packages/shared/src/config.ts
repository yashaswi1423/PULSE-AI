import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import {
  EntitiesFileSchema,
  SourcesFileSchema,
  type EntityConfig,
  type SourceConfig,
} from "./schemas.js";
import {
  AiDirectoryFileSchema,
  BengaluruEventsFileSchema,
  StartupJobsConfigFileSchema,
  type BengaluruEntry,
  type DirectoryEntry,
  type StartupJobsConfigFile,
} from "./directory.js";
import { EMBEDDED_CONFIG } from "./embedded-config.js";

export function resolveConfigDir(explicitDir?: string): string {
  const candidate = explicitDir ?? process.env.CONFIG_DIR;
  if (candidate && fs.existsSync(candidate)) {
    return path.resolve(candidate);
  }
  const searchPaths = [
    path.resolve(process.cwd(), "config"),
    path.resolve(process.cwd(), "../../config"),
    path.resolve(process.cwd(), "../config"),
  ];
  for (const dir of searchPaths) {
    if (fs.existsSync(dir)) return dir;
  }
  return path.resolve(process.cwd(), "config");
}

function readConfigText(fileName: string, embeddedFallback: string, configDir?: string): string {
  const dir = resolveConfigDir(configDir);
  const filePath = path.join(dir, fileName);
  if (fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, "utf8");
  }
  if (embeddedFallback) {
    return embeddedFallback;
  }
  return "";
}

export function loadSourcesConfig(configDir?: string): SourceConfig[] {
  const raw = readConfigText("sources.yaml", EMBEDDED_CONFIG.sourcesYaml, configDir);
  if (!raw) throw new Error("sources.yaml not found");
  const parsed = yaml.load(raw);
  const validated = SourcesFileSchema.parse(parsed);
  return validated.sources;
}

export function loadEntitiesConfig(configDir?: string): EntityConfig[] {
  const raw = readConfigText("entities.json", EMBEDDED_CONFIG.entitiesJson, configDir);
  if (!raw) throw new Error("entities.json not found");
  const parsed = JSON.parse(raw);
  const validated = EntitiesFileSchema.parse(parsed);
  return validated.entities;
}

export function loadAiDirectoryConfig(configDir?: string): DirectoryEntry[] {
  const raw = readConfigText("ai-directory.json", EMBEDDED_CONFIG.aiDirectoryJson, configDir);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  return AiDirectoryFileSchema.parse(parsed).items;
}

export function loadBengaluruEventsConfig(configDir?: string): BengaluruEntry[] {
  const raw = readConfigText("bengaluru-events.json", EMBEDDED_CONFIG.bengaluruEventsJson, configDir);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  return BengaluruEventsFileSchema.parse(parsed).items;
}

export function loadBengaluruStartupsAtsConfig(configDir?: string): StartupJobsConfigFile {
  const raw = readConfigText(
    "bengaluru-startups-ats.json",
    EMBEDDED_CONFIG.bengaluruStartupsAtsJson,
    configDir
  );
  if (!raw) return { version: 1, startups: [], discoveryPortals: [] };
  const parsed = JSON.parse(raw);
  return StartupJobsConfigFileSchema.parse(parsed);
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
