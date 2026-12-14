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
  type BengaluruEntry,
  type DirectoryEntry,
} from "./directory.js";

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

export function loadSourcesConfig(configDir?: string): SourceConfig[] {
  const dir = resolveConfigDir(configDir);
  const filePath = path.join(dir, "sources.yaml");
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = yaml.load(raw);
  const validated = SourcesFileSchema.parse(parsed);
  return validated.sources;
}

export function loadEntitiesConfig(configDir?: string): EntityConfig[] {
  const dir = resolveConfigDir(configDir);
  const filePath = path.join(dir, "entities.json");
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw);
  const validated = EntitiesFileSchema.parse(parsed);
  return validated.entities;
}

export function loadAiDirectoryConfig(configDir?: string): DirectoryEntry[] {
  const dir = resolveConfigDir(configDir);
  const filePath = path.join(dir, "ai-directory.json");
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw);
  return AiDirectoryFileSchema.parse(parsed).items;
}

export function loadBengaluruEventsConfig(configDir?: string): BengaluruEntry[] {
  const dir = resolveConfigDir(configDir);
  const filePath = path.join(dir, "bengaluru-events.json");
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw);
  return BengaluruEventsFileSchema.parse(parsed).items;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
