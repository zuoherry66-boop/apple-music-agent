import { describe, expect, it, vi } from "vitest";
import { AmpApiClient, ConfirmationManager } from "@apple-music-agent/core";
import { handleRemoveFromLibrary, handleRemoveFromPlaylist } from "../src/tools/destructive.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("MCP destructive tools two-step confirmation", () => {
  const credentials = { bearerToken: "jwt", userToken: "user", storefront: "cn" };

  it("enforces dry-run -> confirmation_token -> execute for remove_from_playlist", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // Dry-run fetches playlist tracks
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              id: "i.track1",
              type: "library-songs",
              attributes: {
                name: "七里香",
                artistName: "周杰伦",
                albumName: "七里香",
                durationInMillis: 299000,
              },
            },
          ],
        }),
      )
      // Confirmed DELETE call
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const client = new AmpApiClient({ credentials, fetchImpl: fetchMock });
    const confirmations = new ConfirmationManager();

    // Step 1: dry-run
    const dryRun = await handleRemoveFromPlaylist(client, confirmations, {
      playlist_id: "p.123",
      library_song_ids: ["i.track1"],
      confirm: false,
    });
    expect(dryRun.isError).toBeUndefined();
    const dryPayload = JSON.parse(dryRun.content[0]!.text) as {
      dryRun: boolean;
      confirmation_token: string;
      tracksToRemove: Array<{ name: string }>;
    };
    expect(dryPayload.dryRun).toBe(true);
    expect(dryPayload.tracksToRemove[0]?.name).toBe("七里香");
    expect(dryPayload.confirmation_token).toMatch(/^amc_/);
    // DELETE must NOT have been called yet
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Tampered target IDs must fail
    const tampered = await handleRemoveFromPlaylist(client, confirmations, {
      playlist_id: "p.123",
      library_song_ids: ["i.track1", "i.extra"],
      confirm: true,
      confirmation_token: dryPayload.confirmation_token,
    });
    expect(tampered.isError).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Step 2: valid confirm
    const confirmed = await handleRemoveFromPlaylist(client, confirmations, {
      playlist_id: "p.123",
      library_song_ids: ["i.track1"],
      confirm: true,
      confirmation_token: dryPayload.confirmation_token,
    });
    expect(confirmed.isError).toBeUndefined();
    const confirmPayload = JSON.parse(confirmed.content[0]!.text) as {
      dryRun: boolean;
      removedCount: number;
    };
    expect(confirmPayload.dryRun).toBe(false);
    expect(confirmPayload.removedCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("DELETE");
  });

  it("blocks remove_from_library with confirm=true when token is missing and warns in dry-run", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        data: [
          {
            id: "i.lib1",
            type: "library-songs",
            attributes: {
              name: "夜曲",
              artistName: "周杰伦",
              albumName: "十一月的萧邦",
              durationInMillis: 226000,
            },
          },
        ],
      }),
    );

    const client = new AmpApiClient({ credentials, fetchImpl: fetchMock });
    const confirmations = new ConfirmationManager();

    const missingToken = await handleRemoveFromLibrary(client, confirmations, {
      library_song_ids: ["i.lib1"],
      confirm: true,
    });
    expect(missingToken.isError).toBe(true);

    const dryRun = await handleRemoveFromLibrary(client, confirmations, {
      library_song_ids: ["i.lib1"],
      confirm: false,
    });
    const parsed = JSON.parse(dryRun.content[0]!.text) as { warning: string };
    expect(parsed.warning).toContain("ALSO remove them from any playlists");
  });
});
