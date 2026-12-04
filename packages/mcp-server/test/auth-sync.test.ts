import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readAuthFile } from "@apple-music-agent/core";
import {
  startBackgroundSyncServer,
  type BackgroundSyncServerHandle,
} from "../src/auth-sync-server.js";

describe("startBackgroundSyncServer (zero-terminal local sync)", () => {
  let handle: BackgroundSyncServerHandle | null = null;
  let tempDir: string | null = null;

  afterEach(async () => {
    if (handle) {
      await handle.close();
      handle = null;
    }
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("blocks regular website origins with 403 and accepts chrome-extension origin with sync header", async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "ama-sync-test-"));
    const authFilePath = path.join(tempDir, "auth.json");

    handle = await startBackgroundSyncServer({
      port: 0,
      authFilePath,
      verifyWithApple: false,
    });
    expect(handle).not.toBeNull();
    const baseUrl = `http://127.0.0.1:${handle!.port}`;

    // 1. Malicious website origin MUST be rejected with 403
    const evilRes = await fetch(`${baseUrl}/sync`, {
      method: "POST",
      headers: {
        Origin: "https://evil.example.com",
        "Content-Type": "application/json",
        "X-Apple-Music-Agent-Sync": "1",
      },
      body: JSON.stringify({ bearerToken: "a", userToken: "b" }),
    });
    expect(evilRes.status).toBe(403);

    // 2. Extension origin without required custom header is rejected with 400
    const missingHeaderRes = await fetch(`${baseUrl}/sync`, {
      method: "POST",
      headers: {
        Origin: "chrome-extension://abcdefghijklmnop",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ bearerToken: "a", userToken: "b" }),
    });
    expect(missingHeaderRes.status).toBe(400);

    // 3. Valid extension origin + custom header writes auth.json
    const okRes = await fetch(`${baseUrl}/sync`, {
      method: "POST",
      headers: {
        Origin: "chrome-extension://abcdefghijklmnop",
        "Content-Type": "application/json",
        "X-Apple-Music-Agent-Sync": "1",
      },
      body: JSON.stringify({
        bearerToken: "Bearer test-jwt",
        userToken: "test-user-token",
        storefront: "cn",
      }),
    });
    expect(okRes.status).toBe(200);
    const saved = await readAuthFile(authFilePath);
    expect(saved?.bearerToken).toBe("test-jwt");
    expect(saved?.userToken).toBe("test-user-token");
    expect(saved?.storefront).toBe("cn");

    // 4. Health check reports credentials present
    const healthRes = await fetch(`${baseUrl}/health`, {
      headers: { Origin: "chrome-extension://abcdefghijklmnop" },
    });
    expect(healthRes.status).toBe(200);
    const healthData = (await healthRes.json()) as { ok: boolean; hasCredentials: boolean; storefront: string };
    expect(healthData.ok).toBe(true);
    expect(healthData.hasCredentials).toBe(true);
    expect(healthData.storefront).toBe("cn");
  });
});
