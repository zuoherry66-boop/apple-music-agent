import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import {
  AmpApiClient,
  getDefaultAuthFilePath,
  normalizeBearerToken,
  readAuthFile,
  saveCredentials,
} from "@apple-music-agent/core";

export const DEFAULT_SYNC_PORT = 48123;
export const SYNC_HEADER_NAME = "x-apple-music-agent-sync";

export interface BackgroundSyncServerOptions {
  port?: number;
  authFilePath?: string;
  verifyWithApple?: boolean;
  secret?: string;
}

export interface BackgroundSyncServerHandle {
  server: Server;
  port: number;
  close: () => Promise<void>;
}

export interface AuthSyncServerOptions {
  port?: number;
  authFilePath?: string;
  skipVerify?: boolean;
  timeoutMs?: number;
}

export function isExtensionOrigin(origin?: string): boolean {
  if (!origin) return false;
  return origin.startsWith("chrome-extension://") || origin.startsWith("moz-extension://");
}

function setCorsHeaders(res: ServerResponse, origin?: string): void {
  if (origin && isExtensionOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    `Content-Type, X-Pairing-Token, ${SYNC_HEADER_NAME}`,
  );
}

async function readJsonBody(
  req: IncomingMessage,
  maxBytes = 64 * 1024,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(JSON.parse(text) as Record<string, unknown>);
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

/**
 * Lightweight background localhost receiver embedded inside the MCP server.
 * Only accepts requests from browser extension origins (chrome-extension:// / moz-extension://)
 * with an explicit custom header to prevent CSRF from regular web pages.
 * Never writes to stdout so MCP stdio JSON-RPC framing stays pristine.
 */
export async function startBackgroundSyncServer(
  options: BackgroundSyncServerOptions = {},
): Promise<BackgroundSyncServerHandle | null> {
  const port = options.port ?? DEFAULT_SYNC_PORT;
  const authFilePath = options.authFilePath ?? getDefaultAuthFilePath();
  const verifyWithApple = options.verifyWithApple ?? false;
  const expectedSecret = options.secret?.trim() || undefined;

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    const hasSyncHeader = req.headers[SYNC_HEADER_NAME] === "1";

    // Reject regular website origins unconditionally. Extension service workers may omit Origin on GET,
    // so allow missing Origin ONLY when the explicit custom sync header is present.
    if (origin ? !isExtensionOrigin(origin) : !hasSyncHeader) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "Forbidden: only local browser extension origins are allowed.",
        }),
      );
      return;
    }

    setCorsHeaders(res, origin);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "GET" && req.url === "/health") {
      try {
        const existing = await readAuthFile(authFilePath);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            service: "apple-music-agent",
            hasCredentials: Boolean(existing?.bearerToken && existing?.userToken),
            storefront: existing?.storefront,
            updatedAt: existing?.updatedAt,
          }),
        );
      } catch (error) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: String(error) }));
      }
      return;
    }

    if (req.method !== "POST" || req.url !== "/sync") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
      return;
    }

    // Require custom header so browsers always perform CORS preflight and simple forms cannot post.
    if (req.headers[SYNC_HEADER_NAME] !== "1") {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: `Missing required header: ${SYNC_HEADER_NAME}: 1` }));
      return;
    }

    if (expectedSecret) {
      const provided = String(req.headers["x-pairing-token"] ?? "").trim();
      if (provided !== expectedSecret) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid sync secret" }));
        return;
      }
    }

    try {
      const body = await readJsonBody(req);
      const bearerToken =
        typeof body.bearerToken === "string" ? normalizeBearerToken(body.bearerToken) : "";
      const userToken = typeof body.userToken === "string" ? body.userToken.trim() : "";
      let storefront =
        typeof body.storefront === "string" ? body.storefront.trim().toLowerCase() : undefined;
      let language = typeof body.language === "string" ? body.language.trim() : undefined;

      if (!bearerToken || !userToken) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "bearerToken and userToken are required" }));
        return;
      }

      if (verifyWithApple || !storefront) {
        try {
          const client = new AmpApiClient({
            credentials: { bearerToken, userToken, storefront, language },
          });
          const status = await client.checkAuthStatus();
          storefront = storefront || status.storefront;
          language = language || status.defaultLanguageTag;
        } catch (verifyError) {
          if (verifyWithApple) {
            throw verifyError;
          }
          // When verifyWithApple is false, still persist tokens if storefront auto-probe fails transiently.
        }
      }

      const savedPath = await saveCredentials(
        { bearerToken, userToken, storefront, language },
        authFilePath,
      );

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          storefront,
          language,
          savedPath,
        }),
      );
    } catch (error) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  });

  return new Promise((resolve) => {
    server.once("error", (err: NodeJS.ErrnoException) => {
      // Another MCP instance may already own the sync port; stay quiet and keep MCP serving.
      if (err.code === "EADDRINUSE" || err.code === "EACCES") {
        resolve(null);
        return;
      }
      console.error("[apple-music-mcp] Background sync server error:", err.message);
      resolve(null);
    });

    server.listen(port, "127.0.0.1", () => {
      server.unref();
      const addr = server.address();
      const actualPort = typeof addr === "object" && addr ? addr.port : port;
      resolve({
        server,
        port: actualPort,
        close: () =>
          new Promise<void>((closeResolve) => {
            server.close(() => closeResolve());
          }),
      });
    });
  });
}

/**
 * Standalone one-time CLI sync receiver (`apple-music-mcp auth-sync`).
 * Useful when syncing before any MCP client has been started.
 */
export async function runAuthSyncServer(options: AuthSyncServerOptions = {}): Promise<void> {
  const port = options.port ?? DEFAULT_SYNC_PORT;
  const authFilePath = options.authFilePath ?? getDefaultAuthFilePath();
  const pairingToken = randomBytes(4).toString("hex").toUpperCase();
  const timeoutMs = options.timeoutMs ?? 5 * 60 * 1000;

  return new Promise((resolve, reject) => {
    const server = createServer(async (req, res) => {
      const origin = req.headers.origin;
      if (origin && !isExtensionOrigin(origin)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Origin not allowed" }));
        return;
      }

      setCorsHeaders(res, origin);

      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method === "GET" && req.url === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, service: "apple-music-agent", mode: "cli-once" }));
        return;
      }

      if (req.method !== "POST" || req.url !== "/sync") {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Not found" }));
        return;
      }

      const providedHeader = req.headers[SYNC_HEADER_NAME] === "1";
      const providedToken = String(req.headers["x-pairing-token"] ?? "").trim().toUpperCase();
      if (!providedHeader && providedToken !== pairingToken) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Unauthorized sync request" }));
        return;
      }

      try {
        const body = await readJsonBody(req);
        const bearerToken =
          typeof body.bearerToken === "string" ? normalizeBearerToken(body.bearerToken) : "";
        const userToken = typeof body.userToken === "string" ? body.userToken.trim() : "";
        let storefront =
          typeof body.storefront === "string" ? body.storefront.trim().toLowerCase() : undefined;
        let language = typeof body.language === "string" ? body.language.trim() : undefined;

        if (!bearerToken || !userToken) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "bearerToken and userToken are required" }));
          return;
        }

        if (!options.skipVerify) {
          const client = new AmpApiClient({
            credentials: { bearerToken, userToken, storefront, language },
          });
          const status = await client.checkAuthStatus();
          storefront = storefront || status.storefront;
          language = language || status.defaultLanguageTag;
        }

        const savedPath = await saveCredentials(
          { bearerToken, userToken, storefront, language },
          authFilePath,
        );

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, storefront, savedPath }));

        console.log(
          `\nCredentials synced successfully to: ${savedPath} (storefront: ${storefront ?? "auto"})`,
        );
        clearTimeout(timer);
        server.close(() => resolve());
      } catch (error) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    });

    const timer = setTimeout(() => {
      console.error("\nAuth sync timed out after 5 minutes. Shutting down.");
      server.close(() => resolve());
    }, timeoutMs);

    server.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });

    server.listen(port, "127.0.0.1", () => {
      console.log("Apple Music Agent — Local One-Time Auth Sync Receiver");
      console.log(`  Listening on : http://127.0.0.1:${port}/sync (localhost only)`);
      console.log(`  Target File  : ${authFilePath}`);
      console.log(
        "\nClick 'Sync to Local MCP Now' in the Chrome extension popup on https://music.apple.com.",
      );
    });
  });
}
