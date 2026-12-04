import { describe, expect, it } from "vitest";
import type { CatalogSong } from "../src/client/types.js";
import { scoreCandidate, selectBestMatch } from "../src/matching/scorer.js";

function makeSong(overrides: Partial<CatalogSong> = {}): CatalogSong {
  return {
    id: "1001",
    type: "songs",
    name: "Blinding Lights",
    artistName: "The Weeknd",
    albumName: "After Hours",
    durationInMillis: 200040,
    isrc: "USUG11904206",
    playable: true,
    playParams: { id: "1001", kind: "song" },
    ...overrides,
  };
}

describe("scoreCandidate & selectBestMatch", () => {
  it("gives 1.0 score for exact ISRC match when playable", () => {
    const candidate = makeSong();
    const result = scoreCandidate(
      {
        title: "Different Localized Title",
        artist: "The Weeknd",
        isrc: "usug11904206",
      },
      candidate,
    );
    expect(result.matchMethod).toBe("isrc");
    expect(result.score).toBe(1);
    expect(result.versionConflict).toBe(false);
  });

  it("flags unplayable storefront songs as unavailable_in_storefront", () => {
    const unplayable = makeSong({ playable: false, playParams: undefined });
    const outcome = selectBestMatch(
      {
        title: "Blinding Lights",
        artist: "The Weeknd",
        isrc: "USUG11904206",
      },
      [unplayable],
    );
    expect(outcome.category).toBe("unmatched");
    expect(outcome.unmatchedReason).toBe("unavailable_in_storefront");
  });

  it("downgrades cover/live versions to needs_confirmation when source is original", () => {
    const liveCover = makeSong({
      id: "2002",
      name: "晴天 (Live 现场版)",
      artistName: "周杰伦",
      isrc: undefined,
      durationInMillis: 269000,
    });

    const outcome = selectBestMatch(
      {
        title: "晴天 (官方完整版)",
        artist: "周杰伦",
        durationMs: 269000,
      },
      [liveCover],
    );

    expect(outcome.category).toBe("needs_confirmation");
    expect(outcome.bestMatch?.versionConflict).toBe(true);
    expect(outcome.bestMatch?.warnings.some((w) => w.includes("Version mismatch"))).toBe(true);
  });

  it("prefers original over cover when both are returned", () => {
    const cover = makeSong({
      id: "3001",
      name: "晴天 (翻唱)",
      artistName: "周杰伦",
      isrc: undefined,
    });
    const original = makeSong({
      id: "3002",
      name: "晴天",
      artistName: "周杰伦",
      isrc: undefined,
      durationInMillis: 269000,
    });

    const outcome = selectBestMatch(
      {
        title: "晴天",
        artist: "周杰伦",
        durationMs: 269000,
      },
      [cover, original],
    );

    expect(outcome.category).toBe("high_confidence");
    expect(outcome.bestMatch?.candidate.id).toBe("3002");
  });
});
