import { describe, expect, it } from "vitest";
import { parseExternalPlaylist } from "../src/matching/parsers.js";

describe("parseExternalPlaylist", () => {
  it("auto-detects and parses Exportify/Spotify CSV with quoted commas and ISRC", () => {
    const csv = [
      'Track Name,Artist Name(s),Album Name,ISRC,Duration (ms)',
      '"Hello, World",Bump of Chicken,Butterflies,JPTO01600001,255000',
      '晴天,周杰伦,叶惠美,,04:29',
    ].join("\n");

    const parsed = parseExternalPlaylist(csv);
    expect(parsed.detectedFormat).toBe("csv");
    expect(parsed.tracks).toHaveLength(2);
    expect(parsed.tracks[0]).toMatchObject({
      title: "Hello, World",
      artist: "Bump of Chicken",
      album: "Butterflies",
      isrc: "JPTO01600001",
      durationMs: 255000,
    });
    expect(parsed.tracks[1]?.durationMs).toBe(269000);
  });

  it("auto-detects and parses nested JSON exports", () => {
    const json = JSON.stringify({
      playlist: {
        tracks: [
          {
            name: "夜曲",
            artists: [{ name: "周杰伦" }],
            album: { name: "十一月的萧邦" },
            external_ids: { isrc: "TWK230501201" },
          },
        ],
      },
    });

    const parsed = parseExternalPlaylist(json);
    expect(parsed.detectedFormat).toBe("json");
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.tracks[0]).toMatchObject({
      title: "夜曲",
      artist: "周杰伦",
      album: "十一月的萧邦",
      isrc: "TWK230501201",
    });
  });

  it("parses numbered plain text lines in Artist - Title and Title - Artist orders", () => {
    const text = `
# My NetEase playlist
1. 周杰伦 - 晴天
2. The Weeknd - Blinding Lights
`;
    const defaultOrder = parseExternalPlaylist(text);
    expect(defaultOrder.detectedFormat).toBe("text");
    expect(defaultOrder.tracks[0]).toMatchObject({ artist: "周杰伦", title: "晴天" });

    const reversed = parseExternalPlaylist("1. 晴天 - 周杰伦", { textOrder: "title-artist" });
    expect(reversed.tracks[0]).toMatchObject({ title: "晴天", artist: "周杰伦" });
  });
});
