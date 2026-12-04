import { describe, expect, it, vi } from "vitest";
import { AmpApiClient } from "@apple-music-agent/core";
import { handleImportExecute, handleImportPreview } from "../src/tools/import.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("MCP playlist import preview and execute", () => {
  const credentials = { bearerToken: "jwt", userToken: "user", storefront: "cn" };

  it("classifies tracks into high_confidence, needs_confirmation, and unmatched", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);

      if (url.includes("filter%5Bisrc%5D")) {
        return jsonResponse({
          data: [
            {
              id: "1001",
              type: "songs",
              attributes: {
                name: "Blinding Lights",
                artistName: "The Weeknd",
                albumName: "After Hours",
                durationInMillis: 200040,
                isrc: "USUG11904206",
                playParams: { id: "1001", kind: "song" },
              },
            },
          ],
        });
      }

      if (url.includes("term=%E6%99%B4%E5%A4%A9")) {
        return jsonResponse({
          results: {
            songs: {
              data: [
                {
                  id: "2002",
                  type: "songs",
                  attributes: {
                    name: "晴天 (Live 现场版)",
                    artistName: "周杰伦",
                    albumName: "演唱会",
                    durationInMillis: 270000,
                    playParams: { id: "2002", kind: "song" },
                  },
                },
              ],
            },
          },
        });
      }

      return jsonResponse({ results: { songs: { data: [] } } });
    });

    const client = new AmpApiClient({ credentials, fetchImpl: fetchMock });

    const preview = await handleImportPreview(client, {
      tracks: [
        { title: "Blinding Lights", artist: "The Weeknd", isrc: "USUG11904206" },
        { title: "晴天 (官方完整版)", artist: "周杰伦" },
        { title: "Nonexistent Indie Track", artist: "Unknown Band" },
      ],
    });

    expect(preview.isError).toBeUndefined();
    const data = JSON.parse(preview.content[0]!.text) as {
      counts: { high_confidence: number; needs_confirmation: number; unmatched: number };
      readyCatalogSongIds: string[];
    };

    expect(data.counts).toEqual({
      high_confidence: 1,
      needs_confirmation: 1,
      unmatched: 1,
    });
    expect(data.readyCatalogSongIds).toEqual(["1001"]);
  });

  it("deduplicates IDs and creates a new playlist on import_playlist_execute", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(
        {
          data: [
            {
              id: "p.new123",
              type: "library-playlists",
              attributes: {
                name: "Migrated Hits",
                canEdit: true,
              },
            },
          ],
        },
        201,
      ),
    );

    const client = new AmpApiClient({ credentials, fetchImpl: fetchMock });
    const exec = await handleImportExecute(client, {
      playlist_name: "Migrated Hits",
      catalog_song_ids: ["1001", "1002", "1001"],
      skip_duplicates: true,
    });

    expect(exec.isError).toBeUndefined();
    const data = JSON.parse(exec.content[0]!.text) as {
      addedCount: number;
      skippedDuplicates: number;
      playlist: { id: string };
    };
    expect(data.playlist.id).toBe("p.new123");
    expect(data.addedCount).toBe(2);
    expect(data.skippedDuplicates).toBe(1);
  });
});
