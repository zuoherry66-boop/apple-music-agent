import type { AuthCredentials } from "../auth/types.js";

export type CatalogResourceType = "songs" | "albums" | "artists";
export type RatingResourceType = "songs" | "library-songs";
export type FavoriteAction = "favorite" | "dislike" | "clear";

export interface StorefrontInfo {
  id: string;
  name: string;
  defaultLanguageTag: string;
  supportedLanguageTags: string[];
  explicitContentPolicy?: string;
}

export interface AuthStatusResult {
  valid: boolean;
  storefront: string;
  storefrontName: string;
  defaultLanguageTag: string;
  explicitContentPolicy?: string;
}

export interface PlayParams {
  id: string;
  kind: string;
  catalogId?: string;
  isLibrary?: boolean;
}

export interface CatalogSong {
  id: string;
  type: "songs";
  name: string;
  artistName: string;
  albumName: string;
  durationInMillis: number;
  isrc?: string;
  releaseDate?: string;
  trackNumber?: number;
  discNumber?: number;
  contentRating?: string;
  url?: string;
  playable: boolean;
  playParams?: PlayParams;
}

export interface CatalogAlbum {
  id: string;
  type: "albums";
  name: string;
  artistName: string;
  trackCount?: number;
  releaseDate?: string;
  url?: string;
  isSingle?: boolean;
}

export interface CatalogArtist {
  id: string;
  type: "artists";
  name: string;
  genreNames: string[];
  url?: string;
}

export interface CatalogSearchResult {
  storefront: string;
  songs: CatalogSong[];
  albums: CatalogAlbum[];
  artists: CatalogArtist[];
  hasMoreSongs: boolean;
  hasMoreAlbums: boolean;
  hasMoreArtists: boolean;
}

export interface LibraryPlaylist {
  id: string;
  type: "library-playlists";
  name: string;
  description?: string;
  canEdit: boolean;
  dateAdded?: string;
  hasCatalog?: boolean;
  isPublic?: boolean;
}

export interface LibraryTrack {
  id: string;
  type: "library-songs" | "songs" | string;
  name: string;
  artistName: string;
  albumName: string;
  durationInMillis: number;
  catalogId?: string;
  trackNumber?: number;
  discNumber?: number;
  playParams?: PlayParams;
}

export interface RecentlyPlayedTrack {
  id: string;
  type: string;
  name: string;
  artistName: string;
  albumName: string;
  durationInMillis: number;
  isrc?: string;
  catalogId?: string;
  url?: string;
}

export interface PaginationOptions {
  limit?: number;
  offset?: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total?: number;
  nextOffset?: number;
  hasMore: boolean;
}

export interface SearchCatalogOptions extends PaginationOptions {
  term?: string;
  isrcs?: string[];
  types?: CatalogResourceType[];
  storefront?: string;
  language?: string;
}

export interface CreatePlaylistInput {
  name: string;
  description?: string;
  tracks?: Array<{ id: string; type?: "songs" | "library-songs" }>;
}

export interface AddToLibraryInput {
  songIds?: string[];
  albumIds?: string[];
  playlistIds?: string[];
}

export interface SetFavoriteInput {
  id: string;
  resourceType?: RatingResourceType;
  action: FavoriteAction;
}

export interface RemovalItemResult {
  id: string;
  removed: boolean;
  error?: string;
}

export interface AmpClientOptions {
  credentials: AuthCredentials;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  maxRetries?: number;
  baseRetryDelayMs?: number;
}
