import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MissingCredentialsError } from "../client/errors.js";
import type {
  AuthCredentials,
  LoadCredentialsOptions,
  PartialAuthCredentials,
} from "./types.js";

export function getDefaultAuthFilePath(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.APPLE_MUSIC_AUTH_FILE?.trim();
  if (explicit) {
    return explicit;
  }

  const xdgConfigHome = env.XDG_CONFIG_HOME?.trim();
  const baseDir = xdgConfigHome || path.join(os.homedir(), ".config");
  return path.join(baseDir, "apple-music-agent", "auth.json");
}

export function normalizeBearerToken(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.replace(/^Bearer\s+/i, "").trim();
}

export function redactToken(token: string): string {
  const trimmed = token.trim();
  if (trimmed.length <= 12) {
    return "***";
  }
  return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
}

export async function readAuthFile(filePath: string): Promise<PartialAuthCredentials | null> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed = JSON.parse(content) as Record<string, unknown>;
    return {
      bearerToken:
        typeof parsed.bearerToken === "string"
          ? parsed.bearerToken
          : typeof parsed.APPLE_MUSIC_BEARER_TOKEN === "string"
            ? parsed.APPLE_MUSIC_BEARER_TOKEN
            : undefined,
      userToken:
        typeof parsed.userToken === "string"
          ? parsed.userToken
          : typeof parsed.APPLE_MUSIC_USER_TOKEN === "string"
            ? parsed.APPLE_MUSIC_USER_TOKEN
            : undefined,
      storefront:
        typeof parsed.storefront === "string"
          ? parsed.storefront
          : typeof parsed.APPLE_MUSIC_STOREFRONT === "string"
            ? parsed.APPLE_MUSIC_STOREFRONT
            : undefined,
      language:
        typeof parsed.language === "string"
          ? parsed.language
          : typeof parsed.APPLE_MUSIC_LANGUAGE === "string"
            ? parsed.APPLE_MUSIC_LANGUAGE
            : undefined,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export async function loadCredentials(
  options: LoadCredentialsOptions = {},
): Promise<AuthCredentials> {
  const env = options.env ?? process.env;
  const authFilePath = options.authFilePath ?? getDefaultAuthFilePath(env);
  const fileCreds = await readAuthFile(authFilePath);

  const rawBearer = env.APPLE_MUSIC_BEARER_TOKEN?.trim() || fileCreds?.bearerToken?.trim();
  const rawUserToken = env.APPLE_MUSIC_USER_TOKEN?.trim() || fileCreds?.userToken?.trim();
  const storefront =
    env.APPLE_MUSIC_STOREFRONT?.trim().toLowerCase() ||
    fileCreds?.storefront?.trim().toLowerCase() ||
    undefined;
  const language = env.APPLE_MUSIC_LANGUAGE?.trim() || fileCreds?.language?.trim() || undefined;

  if (!rawBearer || !rawUserToken) {
    const missing: string[] = [];
    if (!rawBearer) missing.push("APPLE_MUSIC_BEARER_TOKEN");
    if (!rawUserToken) missing.push("APPLE_MUSIC_USER_TOKEN");
    throw new MissingCredentialsError(
      `Missing Apple Music credentials (${missing.join(", ")}). ` +
        `Please set environment variables or sync credentials to ${authFilePath} using the Chrome extension.`,
    );
  }

  return {
    bearerToken: normalizeBearerToken(rawBearer),
    userToken: rawUserToken,
    storefront,
    language,
    updatedAt: fileCreds?.updatedAt,
  };
}

export async function saveCredentials(
  credentials: AuthCredentials,
  filePath: string = getDefaultAuthFilePath(),
): Promise<string> {
  const dir = path.dirname(filePath);
  await mkdir(dir, { recursive: true, mode: 0o700 });

  const payload: AuthCredentials = {
    bearerToken: normalizeBearerToken(credentials.bearerToken),
    userToken: credentials.userToken.trim(),
    ...(credentials.storefront ? { storefront: credentials.storefront.trim().toLowerCase() } : {}),
    ...(credentials.language ? { language: credentials.language.trim() } : {}),
    updatedAt: credentials.updatedAt ?? new Date().toISOString(),
  };

  await writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });

  try {
    await chmod(filePath, 0o600);
  } catch {
    // Best-effort chmod on platforms where POSIX permissions may not apply.
  }

  return filePath;
}
