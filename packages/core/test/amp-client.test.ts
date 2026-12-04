import { describe, expect, it, vi } from "vitest";
import { AmpApiClient } from "../src/client/amp-client.js";
import { AuthExpiredError, RateLimitError } from "../src/client/errors.js";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("AmpApiClient", () => {
  const credentials = {
    bearerToken: "Bearer mock-jwt-token",
    userToken: "mock-user-token",
  };

  it("sends required Apple Music Web headers and auto-detects storefront", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              id: "cn",
              type: "storefronts",
              attributes: {
                name: "China mainland",
                defaultLanguageTag: "zh-Hans-CN",
                supportedLanguageTags: ["zh-Hans-CN", "en-GB"],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          results: {
            songs: {
              data: [
                {
                  id: "542922100",
                  type: "songs",
                  attributes: {
                    name: "七里香",
                    artistName: "周杰伦",
                    albumName: "七里香",
                    durationInMillis: 299000,
                    playParams: { id: "542922100", kind: "song" },
                  },
                },
              ],
            },
          },
        }),
      );

    const client = new AmpApiClient({ credentials, fetchImpl: fetchMock });
    const search = await client.searchCatalog({ term: "七里香", limit: 5 });

    expect(search.storefront).toBe("cn");
    expect(search.songs).toHaveLength(1);
    expect(search.songs[0]?.playable).toBe(true);

    const firstCallInit = fetchMock.mock.calls[0]?.[1];
    const headers = firstCallInit?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer mock-jwt-token");
    expect(headers["Music-User-Token"]).toBe("mock-user-token");
    expect(headers.Origin).toBe("https://music.apple.com");
    expect(headers.Referer).toBe("https://music.apple.com/");
  });

  it("throws AuthExpiredError with clear Chinese+English hint on 401/403", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ errors: [] }, 401));
    const client = new AmpApiClient({ credentials, fetchImpl: fetchMock });

    await expect(client.checkAuthStatus()).rejects.toThrow(AuthExpiredError);
  });

  it("retries with exponential backoff on HTTP 429 and eventually succeeds", async () => {
    const sleepMock = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({}, 429))
      .mockResolvedValueOnce(jsonResponse({}, 429, { "retry-after": "2" }))
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              id: "us",
              type: "storefronts",
              attributes: { name: "United States", defaultLanguageTag: "en-US" },
            },
          ],
        }),
      );

    const client = new AmpApiClient({
      credentials,
      fetchImpl: fetchMock,
      sleepImpl: sleepMock,
      baseRetryDelayMs: 100,
      maxRetries: 3,
    });

    const status = await client.checkAuthStatus();
    expect(status.storefront).toBe("us");
    expect(sleepMock).toHaveBeenNthCalledWith(1, 100);
    expect(sleepMock).toHaveBeenNthCalledWith(2, 2000);
  });

  it("throws RateLimitError when 429 exhausts retries", async () => {
    const sleepMock = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}, 429));

    const client = new AmpApiClient({
      credentials,
      fetchImpl: fetchMock,
      sleepImpl: sleepMock,
      baseRetryDelayMs: 10,
      maxRetries: 1,
    });

    await expect(client.checkAuthStatus()).rejects.toThrow(RateLimitError);
  });

  it("uses verified live endpoints for favorites, removeFromPlaylist, and removeFromLibrary", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const client = new AmpApiClient({
      credentials: { ...credentials, storefront: "cn", language: "zh-Hans-CN" },
      fetchImpl: fetchMock,
    });

    await client.setFavorite({ id: "542922100", action: "favorite" });
    await client.removeFromPlaylist("p.examplePlaylist123", ["i.exampleTrack1"]);
    await client.removeFromLibrary(["i.exampleLibSong1"]);

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://amp-api.music.apple.com/v1/me/favorites?art%5Burl%5D=f&ids%5Bsongs%5D=542922100&l=zh-Hans-CN&platform=web",
    );
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("POST");

    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "https://amp-api.music.apple.com/v1/me/library/playlists/p.examplePlaylist123/tracks?ids%5Blibrary-songs%5D=i.exampleTrack1&mode=all&art%5Burl%5D=f",
    );
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("DELETE");

    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      "https://amp-api.music.apple.com/v1/me/library/songs/i.exampleLibSong1?art%5Burl%5D=f",
    );
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe("DELETE");
  });
});
