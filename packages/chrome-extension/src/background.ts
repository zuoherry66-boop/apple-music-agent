import {
  DEFAULT_SYNC_PORT,
  STORAGE_KEY,
  type ExtensionMessage,
  type ExtensionResponse,
  type McpHealthInfo,
  type StoredAuthState,
} from "./types.js";

function normalizeBearer(raw: string): string {
  return raw.trim().replace(/^Bearer\s+/i, "").trim();
}

async function readState(): Promise<StoredAuthState> {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  const stored = (result[STORAGE_KEY] as StoredAuthState | undefined) ?? {};
  return {
    autoSync: true,
    syncPort: DEFAULT_SYNC_PORT,
    ...stored,
  };
}

async function writeState(nextState: StoredAuthState): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY]: nextState });
}

async function updateBadge(state: StoredAuthState): Promise<void> {
  if (state.verified === false) {
    await chrome.action.setBadgeText({ text: "!" });
    await chrome.action.setBadgeBackgroundColor({ color: "#dc2626" });
  } else if (state.bearerToken && state.userToken) {
    await chrome.action.setBadgeText({ text: state.lastSyncedAt ? "OK" : "ON" });
    await chrome.action.setBadgeBackgroundColor({ color: "#16a34a" });
  } else if (state.bearerToken || state.userToken) {
    await chrome.action.setBadgeText({ text: "..." });
    await chrome.action.setBadgeBackgroundColor({ color: "#d97706" });
  } else {
    await chrome.action.setBadgeText({ text: "" });
  }
}

async function checkMcpHealth(port: number): Promise<McpHealthInfo> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const response = await fetch(`http://127.0.0.1:${port}/health`, {
      method: "GET",
      headers: {
        "X-Apple-Music-Agent-Sync": "1",
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) {
      return { online: false, port };
    }
    const data = (await response.json()) as {
      ok?: boolean;
      hasCredentials?: boolean;
      storefront?: string;
    };
    return {
      online: Boolean(data.ok),
      port,
      hasCredentials: data.hasCredentials,
      storefront: data.storefront,
    };
  } catch {
    return { online: false, port };
  }
}

async function syncToLocalMcp(
  stateOverride?: StoredAuthState,
  portOverride?: number,
): Promise<ExtensionResponse> {
  const state = stateOverride ?? (await readState());
  const port = portOverride ?? state.syncPort ?? DEFAULT_SYNC_PORT;

  if (!state.bearerToken || !state.userToken) {
    return {
      ok: false,
      error: "Tokens not captured yet. Open https://music.apple.com while signed in first.",
      state,
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(`http://127.0.0.1:${port}/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Apple-Music-Agent-Sync": "1",
      },
      body: JSON.stringify({
        bearerToken: state.bearerToken,
        userToken: state.userToken,
        storefront: state.storefront,
        language: state.language,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const data = (await response.json()) as {
      ok?: boolean;
      error?: string;
      storefront?: string;
      language?: string;
      savedPath?: string;
    };

    if (!response.ok || !data.ok) {
      const errMsg = data.error ?? `Local MCP sync failed (HTTP ${response.status})`;
      const failedState: StoredAuthState = {
        ...state,
        syncPort: port,
        lastSyncError: errMsg,
      };
      await writeState(failedState);
      return { ok: false, error: errMsg, state: failedState };
    }

    const syncedState: StoredAuthState = {
      ...state,
      syncPort: port,
      storefront: data.storefront ?? state.storefront,
      language: data.language ?? state.language,
      lastSyncedAt: new Date().toISOString(),
      lastSavedPath: data.savedPath,
      lastSyncError: undefined,
    };
    await writeState(syncedState);
    await updateBadge(syncedState);

    return {
      ok: true,
      state: syncedState,
      message: `Synced to ${data.savedPath ?? "~/.config/apple-music-agent/auth.json"}`,
    };
  } catch {
    const errMsg = `Local MCP server is offline on 127.0.0.1:${port}. Start your AI client (Claude / Cursor / Antigravity) or click Download auth.json.`;
    const offlineState: StoredAuthState = {
      ...state,
      syncPort: port,
      lastSyncError: errMsg,
    };
    await writeState(offlineState);
    return { ok: false, error: errMsg, state: offlineState };
  }
}

async function persistCapturedTokens(
  bearer?: string,
  userToken?: string,
  userTokenSource?: "header" | "cookie",
  detectedStorefront?: string,
): Promise<void> {
  if (!bearer && !userToken && !detectedStorefront) return;

  const current = await readState();
  const nextBearer = bearer ? normalizeBearer(bearer) : current.bearerToken;

  let nextUserToken = current.userToken;
  let nextUserTokenSource = current.userTokenSource;
  if (userToken) {
    if (userTokenSource === "header" || current.userTokenSource !== "header") {
      nextUserToken = userToken.trim();
      nextUserTokenSource = userTokenSource;
    }
  }

  const nextStorefront = detectedStorefront ?? current.storefront;
  const tokensChanged = nextBearer !== current.bearerToken || nextUserToken !== current.userToken;
  const storefrontChanged = nextStorefront !== current.storefront;

  if (!tokensChanged && !storefrontChanged && current.capturedAt) {
    return;
  }

  const nextState: StoredAuthState = {
    ...current,
    bearerToken: nextBearer,
    userToken: nextUserToken,
    userTokenSource: nextUserTokenSource,
    storefront: nextStorefront,
    capturedAt: tokensChanged || !current.capturedAt ? new Date().toISOString() : current.capturedAt,
    verified: tokensChanged ? undefined : current.verified,
  };

  await writeState(nextState);
  await updateBadge(nextState);

  // Silent auto-sync whenever fresh tokens are captured and autoSync is enabled.
  if (
    nextState.autoSync !== false &&
    nextState.bearerToken &&
    nextState.userToken &&
    (tokensChanged || !nextState.lastSyncedAt)
  ) {
    await syncToLocalMcp(nextState);
  }
}

function extractStorefrontFromUrl(url: string): string | undefined {
  const match = url.match(/\/v1\/catalog\/([a-z]{2})\//i);
  return match?.[1]?.toLowerCase();
}

function extractCookieValue(cookieHeader: string, cookieName: string): string | undefined {
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey?.trim().toLowerCase() === cookieName.toLowerCase()) {
      const value = rest.join("=").trim();
      if (value) {
        try {
          return decodeURIComponent(value);
        } catch {
          return value;
        }
      }
    }
  }
  return undefined;
}

chrome.webRequest.onSendHeaders.addListener(
  (details) => {
    const headers = details.requestHeaders;
    if (!headers || headers.length === 0) return;

    let bearer: string | undefined;
    let headerUserToken: string | undefined;
    let cookieUserToken: string | undefined;

    for (const header of headers) {
      const name = header.name.toLowerCase();
      if (name === "authorization" && header.value) {
        bearer = header.value;
      } else if ((name === "media-user-token" || name === "music-user-token") && header.value) {
        headerUserToken = header.value;
      } else if (name === "cookie" && header.value) {
        cookieUserToken = extractCookieValue(header.value, "media-user-token");
      }
    }

    const userToken = headerUserToken ?? cookieUserToken;
    const source: "header" | "cookie" | undefined = headerUserToken
      ? "header"
      : cookieUserToken
        ? "cookie"
        : undefined;
    const storefront = extractStorefrontFromUrl(details.url);

    if (bearer || userToken || storefront) {
      void persistCapturedTokens(bearer, userToken, source, storefront);
    }
  },
  { urls: ["https://amp-api.music.apple.com/*", "https://music.apple.com/*"] },
  ["requestHeaders", "extraHeaders"],
);

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    const state = await readState();
    await updateBadge(state);
  })();
});

async function verifyStoredAuth(): Promise<ExtensionResponse> {
  const state = await readState();
  if (!state.bearerToken || !state.userToken) {
    return {
      ok: false,
      error: "Tokens not captured yet. Open https://music.apple.com, sign in, and browse or play a song.",
      state,
    };
  }

  try {
    const response = await fetch("https://amp-api.music.apple.com/v1/me/storefront", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${state.bearerToken}`,
        "Music-User-Token": state.userToken,
        "media-user-token": state.userToken,
        Accept: "application/json",
      },
    });

    if (response.status === 401 || response.status === 403) {
      const expiredState: StoredAuthState = {
        ...state,
        verified: false,
        lastVerifiedAt: new Date().toISOString(),
      };
      await writeState(expiredState);
      await updateBadge(expiredState);
      return {
        ok: false,
        error: "Session expired (401/403). Reload https://music.apple.com while signed in to capture fresh tokens.",
        state: expiredState,
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        error: `Apple Music returned HTTP ${response.status}`,
        state,
      };
    }

    const payload = (await response.json()) as {
      data?: Array<{
        id?: string;
        attributes?: { name?: string; defaultLanguageTag?: string };
      }>;
    };
    const first = payload.data?.[0];

    const verifiedState: StoredAuthState = {
      ...state,
      storefront: first?.id?.toLowerCase() ?? state.storefront,
      storefrontName: first?.attributes?.name ?? state.storefrontName,
      language: first?.attributes?.defaultLanguageTag ?? state.language,
      verified: true,
      lastVerifiedAt: new Date().toISOString(),
    };

    await writeState(verifiedState);
    await updateBadge(verifiedState);

    // If autoSync is enabled, push verified storefront & language right away.
    if (verifiedState.autoSync !== false) {
      const syncRes = await syncToLocalMcp(verifiedState);
      if (syncRes.ok) {
        return { ok: true, state: syncRes.state, message: syncRes.message };
      }
    }

    return { ok: true, state: verifiedState };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      state,
    };
  }
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  void (async () => {
    try {
      if (message.type === "GET_AUTH_STATE") {
        const state = await readState();
        const health = await checkMcpHealth(state.syncPort ?? DEFAULT_SYNC_PORT);
        sendResponse({ ok: true, state, health } satisfies ExtensionResponse);
        return;
      }

      if (message.type === "VERIFY_AUTH") {
        const result = await verifyStoredAuth();
        const state = result.state ?? (await readState());
        const health = await checkMcpHealth(state.syncPort ?? DEFAULT_SYNC_PORT);
        sendResponse({ ...result, health });
        return;
      }

      if (message.type === "SYNC_NOW") {
        const state = await readState();
        const port = message.port ?? state.syncPort ?? DEFAULT_SYNC_PORT;
        const result = await syncToLocalMcp(state, port);
        const health = await checkMcpHealth(port);
        sendResponse({ ...result, health });
        return;
      }

      if (message.type === "SET_SYNC_PREFS") {
        const current = await readState();
        const nextState: StoredAuthState = {
          ...current,
          autoSync: message.autoSync,
          syncPort: message.syncPort,
        };
        await writeState(nextState);
        const health = await checkMcpHealth(message.syncPort);
        sendResponse({ ok: true, state: nextState, health } satisfies ExtensionResponse);
        return;
      }

      if (message.type === "CHECK_MCP_HEALTH") {
        const state = await readState();
        const port = message.port ?? state.syncPort ?? DEFAULT_SYNC_PORT;
        const health = await checkMcpHealth(port);
        sendResponse({ ok: true, state, health } satisfies ExtensionResponse);
        return;
      }

      if (message.type === "CLEAR_AUTH") {
        const current = await readState();
        const cleared: StoredAuthState = {
          autoSync: current.autoSync ?? true,
          syncPort: current.syncPort ?? DEFAULT_SYNC_PORT,
        };
        await writeState(cleared);
        await updateBadge(cleared);
        sendResponse({ ok: true, state: cleared } satisfies ExtensionResponse);
        return;
      }

      sendResponse({ ok: false, error: "Unknown message type" } satisfies ExtensionResponse);
    } catch (error) {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      } satisfies ExtensionResponse);
    }
  })();

  return true;
});
