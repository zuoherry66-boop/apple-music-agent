import { describe, expect, it } from "vitest";
import { ConfirmationManager } from "../src/safety/confirmation.js";

describe("ConfirmationManager", () => {
  it("issues and consumes a valid single-use token bound to target IDs", () => {
    const clock = 1_000_000;
    const manager = new ConfirmationManager({ ttlMs: 60_000, now: () => clock });

    const issued = manager.issue({
      operation: "remove_from_playlist",
      playlistId: "p.123",
      targetIds: ["i.b", "i.a"],
    });

    // Order-insensitive ID match
    const first = manager.consume(issued.token, {
      operation: "remove_from_playlist",
      playlistId: "p.123",
      targetIds: ["i.a", "i.b"],
    });
    expect(first).toEqual({ ok: true });

    // Replay blocked
    const replay = manager.consume(issued.token, {
      operation: "remove_from_playlist",
      playlistId: "p.123",
      targetIds: ["i.a", "i.b"],
    });
    expect(replay.ok).toBe(false);
    if (!replay.ok) {
      expect(replay.reason).toBe("ALREADY_USED");
    }
  });

  it("rejects tampered payloads and expired tokens", () => {
    let clock = 1_000_000;
    const manager = new ConfirmationManager({ ttlMs: 10_000, now: () => clock });

    const issued = manager.issue({
      operation: "remove_from_library",
      targetIds: ["i.1"],
    });

    const tampered = manager.consume(issued.token, {
      operation: "remove_from_library",
      targetIds: ["i.1", "i.2"],
    });
    expect(tampered.ok).toBe(false);
    if (!tampered.ok) {
      expect(tampered.reason).toBe("PAYLOAD_MISMATCH");
    }

    clock += 15_000;
    const expired = manager.consume(issued.token, {
      operation: "remove_from_library",
      targetIds: ["i.1"],
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) {
      expect(expired.reason).toBe("EXPIRED_TOKEN");
    }
  });
});
