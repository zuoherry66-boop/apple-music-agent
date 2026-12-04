export interface StoredAuthState {
  bearerToken?: string;
  userToken?: string;
  userTokenSource?: "header" | "cookie";
  storefront?: string;
  storefrontName?: string;
  language?: string;
  capturedAt?: string;
  lastVerifiedAt?: string;
  verified?: boolean;
  autoSync?: boolean;
  syncPort?: number;
  lastSyncedAt?: string;
  lastSyncError?: string;
  lastSavedPath?: string;
}

export interface McpHealthInfo {
  online: boolean;
  port: number;
  hasCredentials?: boolean;
  storefront?: string;
}

export type ExtensionMessage =
  | { type: "GET_AUTH_STATE" }
  | { type: "VERIFY_AUTH" }
  | { type: "CLEAR_AUTH" }
  | { type: "SYNC_NOW"; port?: number }
  | { type: "SET_SYNC_PREFS"; autoSync: boolean; syncPort: number }
  | { type: "CHECK_MCP_HEALTH"; port?: number };

export type ExtensionResponse =
  | { ok: true; state: StoredAuthState; health?: McpHealthInfo; message?: string }
  | { ok: false; error: string; state?: StoredAuthState; health?: McpHealthInfo };

export const STORAGE_KEY = "appleMusicAuthState";
export const DEFAULT_SYNC_PORT = 48123;
