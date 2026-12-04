import { normalizeBearerToken } from "../auth/credentials.js";
import { AMP_API_BASE_URL, AmpEndpoints } from "./endpoints.js";
import { ApiRequestError, AuthExpiredError, RateLimitError } from "./errors.js";
import type {
  AddToLibraryInput,
  AmpClientOptions,
  AuthStatusResult,
  CatalogAlbum,
  CatalogArtist,
  CatalogResourceType,
  CatalogSearchResult,
  CatalogSong,
  CreatePlaylistInput,
  LibraryPlaylist,
  LibraryTrack,
  PaginatedResult,
  PaginationOptions,
  PlayParams,
  RecentlyPlayedTrack,
  RemovalItemResult,
  SearchCatalogOptions,
  SetFavoriteInput,
  StorefrontInfo,
} from "./types.js";

interface RawResource {
  id: string;
  type: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, { data?: RawResource[] }>;
}

interface RawListResponse {
  data?: RawResource[];
  next?: string;
  meta?: { total?: number };
}

interface RawSearchSection {
  data?: RawResource[];
  next?: string;
}

interface RawSearchResponse {
  results?: {
    songs?: RawSearchSection;
    albums?: RawSearchSection;
    artists?: RawSearchSection;
  };
}

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_RETRY_DELAY_MS = 500;
const CHUNK_SIZE_CATALOG = 25;
const CHUNK_SIZE_PLAYLIST_ADD = 100;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function parseNextOffset(nextUrl?: string): number | undefined {
  if (!nextUrl) return undefined;
  try {
    const parsed = new URL(nextUrl, AMP_API_BASE_URL);
    const offsetStr = parsed.searchParams.get("offset");
    if (!offsetStr) return undefined;
    const offset = Number.parseInt(offsetStr, 10);
    return Number.isFinite(offset) ? offset : undefined;
  } catch {
    return undefined;
  }
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function parsePlayParams(raw: unknown): PlayParams | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== "string" || typeof obj.kind !== "string") return undefined;
  return {
    id: obj.id,
    kind: obj.kind,
    catalogId: asOptionalString(obj.catalogId),
    isLibrary: typeof obj.isLibrary === "boolean" ? obj.isLibrary : undefined,
  };
}

function mapCatalogSong(raw: RawResource): CatalogSong {
  const attrs = raw.attributes ?? {};
  const playParams = parsePlayParams(attrs.playParams);
  return {
    id: raw.id,
    type: "songs",
    name: asString(attrs.name),
    artistName: asString(attrs.artistName),
    albumName: asString(attrs.albumName),
    durationInMillis: asNumber(attrs.durationInMillis),
    isrc: asOptionalString(attrs.isrc),
    releaseDate: asOptionalString(attrs.releaseDate),
    trackNumber: typeof attrs.trackNumber === "number" ? attrs.trackNumber : undefined,
    discNumber: typeof attrs.discNumber === "number" ? attrs.discNumber : undefined,
    contentRating: asOptionalString(attrs.contentRating),
    url: asOptionalString(attrs.url),
    playable: Boolean(playParams),
    playParams,
  };
}

function mapCatalogAlbum(raw: RawResource): CatalogAlbum {
  const attrs = raw.attributes ?? {};
  return {
    id: raw.id,
    type: "albums",
    name: asString(attrs.name),
    artistName: asString(attrs.artistName),
    trackCount: typeof attrs.trackCount === "number" ? attrs.trackCount : undefined,
    releaseDate: asOptionalString(attrs.releaseDate),
    url: asOptionalString(attrs.url),
    isSingle: typeof attrs.isSingle === "boolean" ? attrs.isSingle : undefined,
  };
}

function mapCatalogArtist(raw: RawResource): CatalogArtist {
  const attrs = raw.attributes ?? {};
  const genreNames = Array.isArray(attrs.genreNames)
    ? attrs.genreNames.filter((item): item is string => typeof item === "string")
    : [];
  return {
    id: raw.id,
    type: "artists",
    name: asString(attrs.name),
    genreNames,
    url: asOptionalString(attrs.url),
  };
}

function mapLibraryPlaylist(raw: RawResource): LibraryPlaylist {
  const attrs = raw.attributes ?? {};
  const desc = attrs.description as { standard?: string } | undefined;
  return {
    id: raw.id,
    type: "library-playlists",
    name: asString(attrs.name),
    description: asOptionalString(desc?.standard),
    canEdit: Boolean(attrs.canEdit),
    dateAdded: asOptionalString(attrs.dateAdded),
    hasCatalog: typeof attrs.hasCatalog === "boolean" ? attrs.hasCatalog : undefined,
    isPublic: typeof attrs.isPublic === "boolean" ? attrs.isPublic : undefined,
  };
}

function mapLibraryTrack(raw: RawResource): LibraryTrack {
  const attrs = raw.attributes ?? {};
  const playParams = parsePlayParams(attrs.playParams);
  const catalogRel = raw.relationships?.catalog?.data?.[0];
  const catalogId = playParams?.catalogId ?? catalogRel?.id;
  return {
    id: raw.id,
    type: raw.type,
    name: asString(attrs.name),
    artistName: asString(attrs.artistName),
    albumName: asString(attrs.albumName),
    durationInMillis: asNumber(attrs.durationInMillis),
    catalogId,
    trackNumber: typeof attrs.trackNumber === "number" ? attrs.trackNumber : undefined,
    discNumber: typeof attrs.discNumber === "number" ? attrs.discNumber : undefined,
    playParams,
  };
}

function mapRecentlyPlayedTrack(raw: RawResource): RecentlyPlayedTrack {
  const attrs = raw.attributes ?? {};
  const playParams = parsePlayParams(attrs.playParams);
  return {
    id: raw.id,
    type: raw.type,
    name: asString(attrs.name),
    artistName: asString(attrs.artistName),
    albumName: asString(attrs.albumName),
    durationInMillis: asNumber(attrs.durationInMillis),
    isrc: asOptionalString(attrs.isrc),
    catalogId: playParams?.catalogId ?? (raw.type === "songs" ? raw.id : undefined),
    url: asOptionalString(attrs.url),
  };
}

export class AmpApiClient {
  private readonly baseUrl: string;
  private readonly bearerToken: string;
  private readonly userToken: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number) => Promise<void>;
  private readonly maxRetries: number;
  private readonly baseRetryDelayMs: number;

  private cachedStorefront?: StorefrontInfo;
  private configuredStorefront?: string;
  private configuredLanguage?: string;

  constructor(options: AmpClientOptions) {
    this.baseUrl = options.baseUrl ?? AMP_API_BASE_URL;
    this.bearerToken = normalizeBearerToken(options.credentials.bearerToken);
    this.userToken = options.credentials.userToken.trim();
    this.configuredStorefront = options.credentials.storefront?.trim().toLowerCase() || undefined;
    this.configuredLanguage = options.credentials.language?.trim() || undefined;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.sleepImpl = options.sleepImpl ?? defaultSleep;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.baseRetryDelayMs = options.baseRetryDelayMs ?? DEFAULT_BASE_RETRY_DELAY_MS;
  }

  private buildHeaders(hasJsonBody: boolean): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.bearerToken}`,
      "Music-User-Token": this.userToken,
      "media-user-token": this.userToken,
      Origin: "https://music.apple.com",
      Referer: "https://music.apple.com/",
      Accept: "application/json",
    };
    if (hasJsonBody) {
      headers["Content-Type"] = "application/json";
    }
    return headers;
  }

  private parseRetryAfterMs(response: Response, attempt: number): number {
    const header = response.headers.get("retry-after");
    if (header) {
      const seconds = Number(header);
      if (Number.isFinite(seconds) && seconds >= 0) {
        return Math.round(seconds * 1000);
      }
      const retryDate = Date.parse(header);
      if (Number.isFinite(retryDate)) {
        return Math.max(0, retryDate - Date.now());
      }
    }
    return this.baseRetryDelayMs * Math.pow(2, attempt);
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    body?: unknown,
  ): Promise<T> {
    const hasBody = body !== undefined;
    const headers = this.buildHeaders(hasBody);

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const response = await this.fetchImpl(url, {
        method,
        headers,
        body: hasBody ? JSON.stringify(body) : undefined,
      });

      if (response.status === 401 || response.status === 403) {
        const errorBody = await this.safeReadJsonOrText(response);
        throw new AuthExpiredError(response.status, errorBody);
      }

      if (response.status === 429) {
        const delayMs = this.parseRetryAfterMs(response, attempt);
        if (attempt < this.maxRetries) {
          await this.sleepImpl(delayMs);
          continue;
        }
        const errorBody = await this.safeReadJsonOrText(response);
        throw new RateLimitError(delayMs, errorBody);
      }

      if (
        (response.status === 502 || response.status === 503 || response.status === 504) &&
        attempt < this.maxRetries
      ) {
        await this.sleepImpl(this.baseRetryDelayMs * Math.pow(2, attempt));
        continue;
      }

      if (!response.ok) {
        const errorBody = await this.safeReadJsonOrText(response);
        const detailMessage = this.extractErrorDetail(errorBody);
        throw new ApiRequestError(
          `Apple Music API request failed (${method} ${response.status})${detailMessage ? `: ${detailMessage}` : ""}`,
          response.status,
          errorBody,
        );
      }

      if (response.status === 204 || response.status === 202) {
        const text = await response.text();
        if (!text.trim()) {
          return undefined as T;
        }
        try {
          return JSON.parse(text) as T;
        } catch {
          return undefined as T;
        }
      }

      const text = await response.text();
      if (!text.trim()) {
        return undefined as T;
      }
      return JSON.parse(text) as T;
    }

    throw new RateLimitError();
  }

  private async safeReadJsonOrText(response: Response): Promise<unknown> {
    try {
      const text = await response.text();
      if (!text) return undefined;
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    } catch {
      return undefined;
    }
  }

  private extractErrorDetail(body: unknown): string | undefined {
    if (!body || typeof body !== "object") {
      return typeof body === "string" && body.trim() ? body.trim().slice(0, 200) : undefined;
    }
    const errors = (body as { errors?: Array<{ title?: string; detail?: string }> }).errors;
    if (Array.isArray(errors) && errors[0]) {
      return errors[0].detail || errors[0].title;
    }
    return undefined;
  }

  async getStorefront(forceRefresh = false): Promise<StorefrontInfo> {
    if (this.cachedStorefront && !forceRefresh) {
      return this.cachedStorefront;
    }

    const res = await this.request<RawListResponse>("GET", AmpEndpoints.storefront(this.baseUrl));
    const first = res?.data?.[0];
    if (!first) {
      throw new ApiRequestError("Unable to detect user storefront from /v1/me/storefront", 500, res);
    }

    const attrs = first.attributes ?? {};
    const supportedLanguageTags = Array.isArray(attrs.supportedLanguageTags)
      ? attrs.supportedLanguageTags.filter((item): item is string => typeof item === "string")
      : [];

    const info: StorefrontInfo = {
      id: first.id.toLowerCase(),
      name: asString(attrs.name, first.id.toUpperCase()),
      defaultLanguageTag: asString(attrs.defaultLanguageTag, "en-US"),
      supportedLanguageTags,
      explicitContentPolicy: asOptionalString(attrs.explicitContentPolicy),
    };

    this.cachedStorefront = info;
    return info;
  }

  async resolveStorefront(override?: string): Promise<string> {
    if (override?.trim()) {
      return override.trim().toLowerCase();
    }
    if (this.configuredStorefront) {
      return this.configuredStorefront;
    }
    const info = await this.getStorefront();
    return info.id;
  }

  private resolveLanguage(override?: string): string | undefined {
    return override?.trim() || this.configuredLanguage || this.cachedStorefront?.defaultLanguageTag;
  }

  async checkAuthStatus(): Promise<AuthStatusResult> {
    const info = await this.getStorefront(true);
    return {
      valid: true,
      storefront: this.configuredStorefront ?? info.id,
      storefrontName: info.name,
      defaultLanguageTag: info.defaultLanguageTag,
      explicitContentPolicy: info.explicitContentPolicy,
    };
  }

  async searchCatalog(options: SearchCatalogOptions): Promise<CatalogSearchResult> {
    const storefront = await this.resolveStorefront(options.storefront);
    const language = this.resolveLanguage(options.language);

    if (options.isrcs?.length) {
      const songs = await this.getCatalogSongsByIsrc(options.isrcs, storefront, language);
      return {
        storefront,
        songs,
        albums: [],
        artists: [],
        hasMoreSongs: false,
        hasMoreAlbums: false,
        hasMoreArtists: false,
      };
    }

    const term = options.term?.trim();
    if (!term) {
      throw new ApiRequestError("searchCatalog requires either 'term' or 'isrcs'", 400);
    }

    const types: CatalogResourceType[] = options.types?.length ? options.types : ["songs"];
    const limit = Math.min(Math.max(options.limit ?? 10, 1), 25);
    const offset = Math.max(options.offset ?? 0, 0);

    const url = AmpEndpoints.catalogSearch(this.baseUrl, storefront, {
      term,
      types,
      limit,
      offset,
      language,
    });

    const res = await this.request<RawSearchResponse>("GET", url);
    return {
      storefront,
      songs: (res?.results?.songs?.data ?? []).map(mapCatalogSong),
      albums: (res?.results?.albums?.data ?? []).map(mapCatalogAlbum),
      artists: (res?.results?.artists?.data ?? []).map(mapCatalogArtist),
      hasMoreSongs: Boolean(res?.results?.songs?.next),
      hasMoreAlbums: Boolean(res?.results?.albums?.next),
      hasMoreArtists: Boolean(res?.results?.artists?.next),
    };
  }

  async getCatalogSongsByIsrc(
    isrcs: string[],
    storefrontOverride?: string,
    languageOverride?: string,
  ): Promise<CatalogSong[]> {
    const cleaned = Array.from(
      new Set(isrcs.map((code) => code.trim().toUpperCase()).filter(Boolean)),
    );
    if (cleaned.length === 0) return [];

    const storefront = await this.resolveStorefront(storefrontOverride);
    const language = this.resolveLanguage(languageOverride);
    const results: CatalogSong[] = [];

    for (const batch of chunkArray(cleaned, CHUNK_SIZE_CATALOG)) {
      const url = AmpEndpoints.catalogSongsByIsrc(this.baseUrl, storefront, batch, language);
      const res = await this.request<RawListResponse>("GET", url);
      results.push(...(res?.data ?? []).map(mapCatalogSong));
    }

    return results;
  }

  async getCatalogSongsByIds(
    ids: string[],
    storefrontOverride?: string,
    languageOverride?: string,
  ): Promise<CatalogSong[]> {
    const cleaned = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
    if (cleaned.length === 0) return [];

    const storefront = await this.resolveStorefront(storefrontOverride);
    const language = this.resolveLanguage(languageOverride);
    const results: CatalogSong[] = [];

    for (const batch of chunkArray(cleaned, CHUNK_SIZE_CATALOG)) {
      const url = AmpEndpoints.catalogSongsByIds(this.baseUrl, storefront, batch, language);
      try {
        const res = await this.request<RawListResponse>("GET", url);
        results.push(...(res?.data ?? []).map(mapCatalogSong));
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 404) {
          continue;
        }
        throw error;
      }
    }

    return results;
  }

  async getLibraryPlaylists(
    options: PaginationOptions = {},
  ): Promise<PaginatedResult<LibraryPlaylist>> {
    const limit = Math.min(Math.max(options.limit ?? 25, 1), 100);
    const offset = Math.max(options.offset ?? 0, 0);
    const url = AmpEndpoints.libraryPlaylists(this.baseUrl, {
      limit,
      offset,
      language: this.resolveLanguage(),
    });
    const res = await this.request<RawListResponse>("GET", url);
    const items = (res?.data ?? []).map(mapLibraryPlaylist);
    const nextOffset = parseNextOffset(res?.next);
    return {
      items,
      total: res?.meta?.total,
      nextOffset,
      hasMore: Boolean(res?.next),
    };
  }

  async getPlaylistTracks(
    playlistId: string,
    options: PaginationOptions & { includeCatalog?: boolean } = {},
  ): Promise<PaginatedResult<LibraryTrack>> {
    const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
    const offset = Math.max(options.offset ?? 0, 0);
    const url = AmpEndpoints.libraryPlaylistTracks(this.baseUrl, playlistId, {
      limit,
      offset,
      includeCatalog: options.includeCatalog ?? true,
      language: this.resolveLanguage(),
    });
    try {
      const res = await this.request<RawListResponse>("GET", url);
      const items = (res?.data ?? []).map(mapLibraryTrack);
      const nextOffset = parseNextOffset(res?.next);
      return {
        items,
        total: res?.meta?.total,
        nextOffset,
        hasMore: Boolean(res?.next),
      };
    } catch (error) {
      // Empty playlists return 404 on Apple Music API.
      if (error instanceof ApiRequestError && error.status === 404) {
        return { items: [], total: 0, hasMore: false };
      }
      throw error;
    }
  }

  async getAllPlaylistTracks(playlistId: string, maxTracks = 2000): Promise<LibraryTrack[]> {
    const all: LibraryTrack[] = [];
    let offset = 0;

    while (all.length < maxTracks) {
      const page = await this.getPlaylistTracks(playlistId, { limit: 100, offset });
      all.push(...page.items);
      if (!page.hasMore || page.items.length === 0) break;
      offset = page.nextOffset ?? offset + page.items.length;
    }

    return all.slice(0, maxTracks);
  }

  async getLibrarySongs(options: PaginationOptions = {}): Promise<PaginatedResult<LibraryTrack>> {
    const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
    const offset = Math.max(options.offset ?? 0, 0);
    const url = AmpEndpoints.librarySongs(this.baseUrl, {
      limit,
      offset,
      language: this.resolveLanguage(),
    });
    const res = await this.request<RawListResponse>("GET", url);
    const items = (res?.data ?? []).map(mapLibraryTrack);
    const nextOffset = parseNextOffset(res?.next);
    return {
      items,
      total: res?.meta?.total,
      nextOffset,
      hasMore: Boolean(res?.next),
    };
  }

  async getLibrarySongById(librarySongId: string): Promise<LibraryTrack | null> {
    const url = AmpEndpoints.librarySongById(this.baseUrl, librarySongId, this.resolveLanguage());
    try {
      const res = await this.request<RawListResponse>("GET", url);
      const first = res?.data?.[0];
      return first ? mapLibraryTrack(first) : null;
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  async getRecentlyPlayed(
    options: PaginationOptions = {},
  ): Promise<PaginatedResult<RecentlyPlayedTrack>> {
    const limit = Math.min(Math.max(options.limit ?? 25, 1), 30);
    const offset = Math.max(options.offset ?? 0, 0);
    const url = AmpEndpoints.recentlyPlayedTracks(this.baseUrl, {
      limit,
      offset,
      language: this.resolveLanguage(),
    });
    const res = await this.request<RawListResponse>("GET", url);
    const items = (res?.data ?? []).map(mapRecentlyPlayedTrack);
    const nextOffset = parseNextOffset(res?.next);
    return {
      items,
      total: res?.meta?.total,
      nextOffset,
      hasMore: Boolean(res?.next),
    };
  }

  async createPlaylist(input: CreatePlaylistInput): Promise<LibraryPlaylist> {
    const body: Record<string, unknown> = {
      attributes: {
        name: input.name,
        ...(input.description ? { description: input.description } : {}),
      },
    };

    if (input.tracks?.length) {
      body.relationships = {
        tracks: {
          data: input.tracks.slice(0, CHUNK_SIZE_PLAYLIST_ADD).map((track) => ({
            id: track.id,
            type: track.type ?? "songs",
          })),
        },
      };
    }

    const url = AmpEndpoints.createLibraryPlaylist(this.baseUrl, this.resolveLanguage());
    const res = await this.request<RawListResponse>("POST", url, body);
    const created = res?.data?.[0];
    if (!created) {
      throw new ApiRequestError("Playlist creation succeeded but no playlist was returned", 500, res);
    }

    const playlist = mapLibraryPlaylist(created);

    if (input.tracks && input.tracks.length > CHUNK_SIZE_PLAYLIST_ADD) {
      await this.addToPlaylist(playlist.id, input.tracks.slice(CHUNK_SIZE_PLAYLIST_ADD));
    }

    return playlist;
  }

  async addToLibrary(input: AddToLibraryInput): Promise<void> {
    const hasAny =
      Boolean(input.songIds?.length) ||
      Boolean(input.albumIds?.length) ||
      Boolean(input.playlistIds?.length);

    if (!hasAny) {
      throw new ApiRequestError(
        "addToLibrary requires at least one of songIds, albumIds, or playlistIds",
        400,
      );
    }

    const language = this.resolveLanguage();

    for (const batch of chunkArray(input.songIds ?? [], CHUNK_SIZE_CATALOG)) {
      const url = AmpEndpoints.addToLibrary(this.baseUrl, { songIds: batch, language });
      await this.request<void>("POST", url);
    }

    for (const batch of chunkArray(input.albumIds ?? [], CHUNK_SIZE_CATALOG)) {
      const url = AmpEndpoints.addToLibrary(this.baseUrl, { albumIds: batch, language });
      await this.request<void>("POST", url);
    }

    for (const batch of chunkArray(input.playlistIds ?? [], CHUNK_SIZE_CATALOG)) {
      const url = AmpEndpoints.addToLibrary(this.baseUrl, { playlistIds: batch, language });
      await this.request<void>("POST", url);
    }
  }

  async addToPlaylist(
    playlistId: string,
    tracks: Array<{ id: string; type?: "songs" | "library-songs" }>,
  ): Promise<{ addedCount: number }> {
    if (tracks.length === 0) {
      return { addedCount: 0 };
    }

    const url = AmpEndpoints.addToPlaylist(this.baseUrl, playlistId, this.resolveLanguage());
    for (const batch of chunkArray(tracks, CHUNK_SIZE_PLAYLIST_ADD)) {
      await this.request<void>("POST", url, {
        data: batch.map((t) => ({ id: t.id, type: t.type ?? "songs" })),
      });
    }

    return { addedCount: tracks.length };
  }

  async setFavorite(input: SetFavoriteInput): Promise<{ id: string; action: string; resourceType: string }> {
    const resourceType = input.resourceType ?? (input.id.startsWith("i.") ? "library-songs" : "songs");
    const language = this.resolveLanguage();

    if (input.action === "favorite") {
      const url = AmpEndpoints.favorites(this.baseUrl, {
        id: input.id,
        resourceType,
        language,
      });
      await this.request<void>("POST", url);
      return { id: input.id, action: input.action, resourceType };
    }

    if (input.action === "dislike") {
      const url = AmpEndpoints.rating(this.baseUrl, resourceType, input.id);
      await this.request<void>("PUT", url, {
        type: "rating",
        attributes: { value: -1 },
      });
      return { id: input.id, action: input.action, resourceType };
    }

    // Clear both modern favorite flag and legacy/dislike rating cleanly.
    const favUrl = AmpEndpoints.favorites(this.baseUrl, {
      id: input.id,
      resourceType,
      language,
    });
    const ratingUrl = AmpEndpoints.rating(this.baseUrl, resourceType, input.id);

    await this.ignoreNotFound(() => this.request<void>("DELETE", favUrl));
    await this.ignoreNotFound(() => this.request<void>("DELETE", ratingUrl));

    return { id: input.id, action: input.action, resourceType };
  }

  async removeFromPlaylist(
    playlistId: string,
    librarySongIds: string[],
  ): Promise<RemovalItemResult[]> {
    const uniqueIds = Array.from(new Set(librarySongIds.map((id) => id.trim()).filter(Boolean)));
    const results: RemovalItemResult[] = [];

    for (const songId of uniqueIds) {
      const url = AmpEndpoints.removeFromPlaylist(this.baseUrl, playlistId, [songId]);
      try {
        await this.request<void>("DELETE", url);
        results.push({ id: songId, removed: true });
      } catch (error) {
        if (error instanceof AuthExpiredError) throw error;
        results.push({
          id: songId,
          removed: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return results;
  }

  async removeFromLibrary(librarySongIds: string[]): Promise<RemovalItemResult[]> {
    const uniqueIds = Array.from(new Set(librarySongIds.map((id) => id.trim()).filter(Boolean)));
    const results: RemovalItemResult[] = [];

    for (const songId of uniqueIds) {
      const url = AmpEndpoints.removeFromLibrary(this.baseUrl, songId);
      try {
        await this.request<void>("DELETE", url);
        results.push({ id: songId, removed: true });
      } catch (error) {
        if (error instanceof AuthExpiredError) throw error;
        results.push({
          id: songId,
          removed: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return results;
  }

  private async ignoreNotFound(fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 404) {
        return;
      }
      throw error;
    }
  }
}
