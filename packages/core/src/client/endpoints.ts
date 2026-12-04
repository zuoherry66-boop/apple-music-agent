import type { CatalogResourceType, RatingResourceType } from "./types.js";

export const AMP_API_BASE_URL = "https://amp-api.music.apple.com";

export interface QueryParams {
  [key: string]: string | number | undefined;
}

export function buildUrl(baseUrl: string, path: string, query?: QueryParams): string {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${normalizedBase}${normalizedPath}`);

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

/**
 * Centralized Apple Music amp-api endpoint definitions.
 * Private web endpoints (favorites, removeFromPlaylist, removeFromLibrary)
 * were verified against live music.apple.com web player requests.
 */
export const AmpEndpoints = {
  storefront(baseUrl: string): string {
    return buildUrl(baseUrl, "/v1/me/storefront");
  },

  catalogSearch(
    baseUrl: string,
    storefront: string,
    params: {
      term: string;
      types: CatalogResourceType[];
      limit: number;
      offset: number;
      language?: string;
    },
  ): string {
    return buildUrl(baseUrl, `/v1/catalog/${encodeURIComponent(storefront)}/search`, {
      term: params.term,
      types: params.types.join(","),
      limit: params.limit,
      offset: params.offset,
      l: params.language,
      "art[url]": "f",
      platform: "web",
    });
  },

  catalogSongsByIsrc(
    baseUrl: string,
    storefront: string,
    isrcs: string[],
    language?: string,
  ): string {
    return buildUrl(baseUrl, `/v1/catalog/${encodeURIComponent(storefront)}/songs`, {
      "filter[isrc]": isrcs.join(","),
      l: language,
      "art[url]": "f",
      platform: "web",
    });
  },

  catalogSongsByIds(
    baseUrl: string,
    storefront: string,
    ids: string[],
    language?: string,
  ): string {
    return buildUrl(baseUrl, `/v1/catalog/${encodeURIComponent(storefront)}/songs`, {
      ids: ids.join(","),
      l: language,
      "art[url]": "f",
      platform: "web",
    });
  },

  libraryPlaylists(
    baseUrl: string,
    params: { limit: number; offset: number; language?: string },
  ): string {
    return buildUrl(baseUrl, "/v1/me/library/playlists", {
      limit: params.limit,
      offset: params.offset,
      l: params.language,
      "art[url]": "f",
      platform: "web",
    });
  },

  libraryPlaylistTracks(
    baseUrl: string,
    playlistId: string,
    params: { limit: number; offset: number; includeCatalog?: boolean; language?: string },
  ): string {
    return buildUrl(
      baseUrl,
      `/v1/me/library/playlists/${encodeURIComponent(playlistId)}/tracks`,
      {
        limit: params.limit,
        offset: params.offset,
        include: params.includeCatalog ? "catalog" : undefined,
        l: params.language,
        "art[url]": "f",
        platform: "web",
      },
    );
  },

  librarySongs(
    baseUrl: string,
    params: { limit: number; offset: number; language?: string },
  ): string {
    return buildUrl(baseUrl, "/v1/me/library/songs", {
      limit: params.limit,
      offset: params.offset,
      l: params.language,
      "art[url]": "f",
      platform: "web",
    });
  },

  librarySongById(baseUrl: string, librarySongId: string, language?: string): string {
    return buildUrl(baseUrl, `/v1/me/library/songs/${encodeURIComponent(librarySongId)}`, {
      l: language,
      "art[url]": "f",
      platform: "web",
    });
  },

  recentlyPlayedTracks(
    baseUrl: string,
    params: { limit: number; offset: number; language?: string },
  ): string {
    return buildUrl(baseUrl, "/v1/me/recent/played/tracks", {
      limit: params.limit,
      offset: params.offset,
      l: params.language,
      "art[url]": "f",
      platform: "web",
    });
  },

  createLibraryPlaylist(baseUrl: string, language?: string): string {
    return buildUrl(baseUrl, "/v1/me/library/playlists", {
      l: language,
      "art[url]": "f",
      platform: "web",
    });
  },

  addToLibrary(
    baseUrl: string,
    params: { songIds?: string[]; albumIds?: string[]; playlistIds?: string[]; language?: string },
  ): string {
    const query: QueryParams = {
      "art[url]": "f",
      l: params.language,
      platform: "web",
    };
    if (params.songIds?.length) {
      query["ids[songs]"] = params.songIds.join(",");
    }
    if (params.albumIds?.length) {
      query["ids[albums]"] = params.albumIds.join(",");
    }
    if (params.playlistIds?.length) {
      query["ids[playlists]"] = params.playlistIds.join(",");
    }
    return buildUrl(baseUrl, "/v1/me/library", query);
  },

  addToPlaylist(baseUrl: string, playlistId: string, language?: string): string {
    return buildUrl(
      baseUrl,
      `/v1/me/library/playlists/${encodeURIComponent(playlistId)}/tracks`,
      {
        l: language,
        "art[url]": "f",
        platform: "web",
      },
    );
  },

  /**
   * Verified live endpoint for Star/Favorite on Apple Music Web:
   * POST/DELETE /v1/me/favorites?art[url]=f&ids[songs]=<id>&l=<lang>&platform=web
   */
  favorites(
    baseUrl: string,
    params: { id: string; resourceType: RatingResourceType; language?: string },
  ): string {
    return buildUrl(baseUrl, "/v1/me/favorites", {
      "art[url]": "f",
      [`ids[${params.resourceType}]`]: params.id,
      l: params.language,
      platform: "web",
    });
  },

  /**
   * Ratings endpoint used for Suggest Less (value: -1) and clearing legacy ratings.
   */
  rating(baseUrl: string, resourceType: RatingResourceType, id: string): string {
    return buildUrl(
      baseUrl,
      `/v1/me/ratings/${encodeURIComponent(resourceType)}/${encodeURIComponent(id)}`,
      {
        "art[url]": "f",
        platform: "web",
      },
    );
  },

  /**
   * Verified live endpoint for removing tracks from a library playlist:
   * DELETE /v1/me/library/playlists/{playlistId}/tracks?ids[library-songs]={ids}&mode=all&art[url]=f
   */
  removeFromPlaylist(baseUrl: string, playlistId: string, librarySongIds: string[]): string {
    return buildUrl(
      baseUrl,
      `/v1/me/library/playlists/${encodeURIComponent(playlistId)}/tracks`,
      {
        "ids[library-songs]": librarySongIds.join(","),
        mode: "all",
        "art[url]": "f",
      },
    );
  },

  /**
   * Verified live endpoint for deleting a song from the user's library:
   * DELETE /v1/me/library/songs/{librarySongId}?art[url]=f
   */
  removeFromLibrary(baseUrl: string, librarySongId: string): string {
    return buildUrl(baseUrl, `/v1/me/library/songs/${encodeURIComponent(librarySongId)}`, {
      "art[url]": "f",
    });
  },
} as const;
