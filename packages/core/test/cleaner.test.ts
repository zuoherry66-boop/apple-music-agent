import { describe, expect, it } from "vitest";
import { cleanArtistName, cleanTrackTitle, normalizeText } from "../src/matching/cleaner.js";

describe("cleanTrackTitle", () => {
  it("strips marketing noise and preserves clean title", () => {
    const res = cleanTrackTitle("晴天 (电影《不能说的秘密》主题曲) [官方MV] (2023 Remastered)");
    expect(res.cleaned).toBe("晴天");
    expect(res.versionTags).toEqual([]);
    expect(res.strippedNoise.length).toBeGreaterThanOrEqual(2);
  });

  it("extracts version tags for live, remix, cover, and instrumental tracks", () => {
    expect(cleanTrackTitle("Hotel California (Live at The Forum)").versionTags).toContain("live");
    expect(cleanTrackTitle("Blinding Lights - Remix").versionTags).toContain("remix");
    expect(cleanTrackTitle("夜曲 (伴奏)").versionTags).toContain("instrumental");
    expect(cleanTrackTitle("稻香 【翻唱】").versionTags).toContain("cover");
    expect(cleanTrackTitle("Someone Like You (DJ版)").versionTags).toContain("dj");
  });

  it("extracts featured artists from parentheses and inline feat.", () => {
    const res1 = cleanTrackTitle("Stay (feat. Justin Bieber)");
    expect(res1.cleaned).toBe("Stay");
    expect(res1.featuredArtists).toEqual(["Justin Bieber"]);

    const res2 = cleanTrackTitle("Sunflower feat. Swae Lee");
    expect(res2.cleaned).toBe("Sunflower");
    expect(res2.featuredArtists).toEqual(["Swae Lee"]);
  });
});

describe("cleanArtistName & normalizeText", () => {
  it("splits multi-artist collaborations and merges extra featured artists", () => {
    const res = cleanArtistName("The Kid LAROI & Justin Bieber", ["Justin Bieber"]);
    expect(res.primary).toBe("The Kid LAROI");
    expect(res.all).toEqual(["The Kid LAROI", "Justin Bieber"]);
    expect(res.normalizedAll).toEqual(["the kid laroi", "justin bieber"]);
  });

  it("normalizes fullwidth characters, quotes, and case", () => {
    expect(normalizeText("Don’t Stop Me Now！")).toBe("dont stop me now");
  });
});
