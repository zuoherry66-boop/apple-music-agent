import { describe, expect, it } from "vitest";
import { analyzeDuplicates } from "../src/matching/dedup.js";

describe("analyzeDuplicates", () => {
  it("detects duplicates by catalogId, ISRC, and normalized metadata + duration", () => {
    const report = analyzeDuplicates([
      {
        id: "i.1",
        name: "七里香",
        artistName: "周杰伦",
        durationInMillis: 299000,
        catalogId: "542922100",
      },
      {
        id: "i.2",
        name: "七里香",
        artistName: "周杰伦",
        durationInMillis: 299000,
        catalogId: "542922100",
      },
      {
        id: "i.3",
        name: "Blinding Lights (2020 Remaster)",
        artistName: "The Weeknd",
        durationInMillis: 201000,
      },
      {
        id: "i.4",
        name: "Blinding Lights",
        artistName: "The Weeknd",
        durationInMillis: 200000,
      },
      {
        id: "i.5",
        name: "Blinding Lights (Live)",
        artistName: "The Weeknd",
        durationInMillis: 215000,
      },
    ]);

    expect(report.totalTracks).toBe(5);
    expect(report.uniqueCount).toBe(3);
    expect(report.duplicateCount).toBe(2);
    expect(report.duplicateTrackIds).toEqual(["i.2", "i.4"]);
  });
});
