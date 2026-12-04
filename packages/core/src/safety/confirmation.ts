import { createHash, randomBytes } from "node:crypto";

export type DestructiveOperation = "remove_from_playlist" | "remove_from_library";

export interface ConfirmationPayload {
  operation: DestructiveOperation;
  playlistId?: string;
  targetIds: string[];
}

export interface IssuedConfirmation {
  token: string;
  expiresAt: string;
  ttlSeconds: number;
}

export type ConfirmationValidationResult =
  | { ok: true }
  | {
      ok: false;
      reason: "INVALID_TOKEN" | "EXPIRED_TOKEN" | "ALREADY_USED" | "PAYLOAD_MISMATCH";
      message: string;
    };

interface StoredRecord {
  fingerprint: string;
  expiresAtMs: number;
  consumed: boolean;
}

export interface ConfirmationManagerOptions {
  ttlMs?: number;
  now?: () => number;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function computePayloadFingerprint(payload: ConfirmationPayload): string {
  const normalized = {
    operation: payload.operation,
    playlistId: payload.playlistId?.trim() ?? "",
    targetIds: Array.from(new Set(payload.targetIds.map((id) => id.trim()).filter(Boolean))).sort(),
  };
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

export class ConfirmationManager {
  private readonly records = new Map<string, StoredRecord>();
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(options: ConfirmationManagerOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.now = options.now ?? (() => Date.now());
  }

  issue(payload: ConfirmationPayload): IssuedConfirmation {
    this.pruneExpired();

    const token = `amc_${randomBytes(18).toString("base64url")}`;
    const expiresAtMs = this.now() + this.ttlMs;

    this.records.set(token, {
      fingerprint: computePayloadFingerprint(payload),
      expiresAtMs,
      consumed: false,
    });

    return {
      token,
      expiresAt: new Date(expiresAtMs).toISOString(),
      ttlSeconds: Math.round(this.ttlMs / 1000),
    };
  }

  consume(token: string, payload: ConfirmationPayload): ConfirmationValidationResult {
    const record = this.records.get(token.trim());
    if (!record) {
      return {
        ok: false,
        reason: "INVALID_TOKEN",
        message:
          "Invalid or unknown confirmation_token. Run the tool with confirm=false first to preview tracks and obtain a fresh token.",
      };
    }

    if (record.consumed) {
      return {
        ok: false,
        reason: "ALREADY_USED",
        message:
          "This confirmation_token has already been used. Run a new dry-run preview (confirm=false) to delete additional tracks.",
      };
    }

    if (this.now() > record.expiresAtMs) {
      this.records.delete(token.trim());
      return {
        ok: false,
        reason: "EXPIRED_TOKEN",
        message:
          "This confirmation_token has expired. Run the tool with confirm=false again to preview and generate a new token.",
      };
    }

    const expectedFingerprint = computePayloadFingerprint(payload);
    if (record.fingerprint !== expectedFingerprint) {
      return {
        ok: false,
        reason: "PAYLOAD_MISMATCH",
        message:
          "The confirmation_token does not match the requested operation, playlistId, or track IDs. Run a fresh dry-run preview first.",
      };
    }

    record.consumed = true;
    return { ok: true };
  }

  private pruneExpired(): void {
    const current = this.now();
    for (const [token, record] of this.records.entries()) {
      if (current > record.expiresAtMs || record.consumed) {
        this.records.delete(token);
      }
    }
  }
}
