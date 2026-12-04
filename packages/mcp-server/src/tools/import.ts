import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type {
  AmpApiClient,
  CatalogSong,
  SourceTrackInput,
  TrackMatchOutcome,
} from "@apple-music-agent/core";
import {
  cleanArtistName,
  cleanTrackTitle,
  parseExternalPlaylist,
  selectBestMatch,
} from "@apple-music-agent/core";
import { z } from "zod";
import { errorResult, okResult, type ToolContext } from "./context.js";

const SEARCH_CONCURRENCY = 4;

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function runWorker(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]!, idx);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

export interface ImportPreviewArgs {
  raw_content?: string;
  tracks?: Array<{
    title: string;
    artist: string;
    album?: string;
    isrc?: string;
    duration_ms?: number;
  }>;
  format?: "auto" | "csv" | "json" | "text";
  text_order?: "auto" | "artist-title" | "title-artist";
  storefront?: string;
}

export async function handleImportPreview(client: AmpApiClient, args: ImportPreviewArgs) {
  let parsedTracks: SourceTrackInput[] = [];
  let detectedFormat = "structured";
  let skippedLines: string[] = [];

  if (args.tracks && args.tracks.length > 0) {
    parsedTracks = args.tracks.map((t, idx) => ({
      title: t.title,
      artist: t.artist,
      album: t.album,
      isrc: t.isrc,
      durationMs: t.duration_ms,
      sourceIndex: idx,
    }));
  } else if (args.raw_content?.trim()) {
    const parsed = parseExternalPlaylist(args.raw_content, {
      format: args.format ?? "auto",
      textOrder: args.text_order ?? "auto",
    });
    parsedTracks = parsed.tracks;
    detectedFormat = parsed.detectedFormat;
    skippedLines = parsed.skippedLines;
  } else {
    return errorResult(
      new Error("Provide either 'raw_content' (CSV/JSON/text) or a structured 'tracks' array."),
    );
  }

  if (parsedTracks.length === 0) {
    return errorResult(new Error("No tracks could be parsed from the provided input."));
  }

  const storefront = await client.resolveStorefront(args.storefront);

  // 1. Batch-fetch all ISRCs first for fast exact matches.
  const isrcs = parsedTracks
    .map((t) => t.isrc?.trim().toUpperCase())
    .filter((code): code is string => Boolean(code));

  const isrcMap = new Map<string, CatalogSong[]>();
  if (isrcs.length > 0) {
    const isrcSongs = await client.getCatalogSongsByIsrc(isrcs, storefront);
    for (const song of isrcSongs) {
      const code = song.isrc?.trim().toUpperCase();
      if (!code) continue;
      const list = isrcMap.get(code) ?? [];
      list.push(song);
      isrcMap.set(code, list);
    }
  }

  // 2. Resolve each track (ISRC first, fallback to cleaned keyword search).
  const outcomes: TrackMatchOutcome[] = await mapWithConcurrency(
    parsedTracks,
    SEARCH_CONCURRENCY,
    async (source) => {
      const code = source.isrc?.trim().toUpperCase();
      if (code && isrcMap.has(code)) {
        const isrcOutcome = selectBestMatch(source, isrcMap.get(code)!);
        if (isrcOutcome.category === "high_confidence") {
          return isrcOutcome;
        }
      }

      const cleanedTitle = cleanTrackTitle(source.title);
      const cleanedArtist = cleanArtistName(source.artist, cleanedTitle.featuredArtists);
      const queryParts = [cleanedTitle.cleaned, cleanedArtist.primary].filter(Boolean);
      const query = queryParts.join(" ").trim();

      if (!query) {
        return selectBestMatch(source, []);
      }

      const searchRes = await client.searchCatalog({
        term: query,
        types: ["songs"],
        limit: 8,
        storefront,
      });

      const combinedCandidates = [
        ...(code && isrcMap.has(code) ? isrcMap.get(code)! : []),
        ...searchRes.songs,
      ];

      // Deduplicate candidates by catalog ID before scoring
      const uniqueCandidates = Array.from(
        new Map(combinedCandidates.map((song) => [song.id, song])).values(),
      );

      return selectBestMatch(source, uniqueCandidates);
    },
  );

  const highConfidence = outcomes
    .filter((o) => o.category === "high_confidence" && o.bestMatch)
    .map((o) => ({
      sourceIndex: o.source.sourceIndex,
      source: { title: o.source.title, artist: o.source.artist, isrc: o.source.isrc },
      matched: {
        catalogId: o.bestMatch!.candidate.id,
        name: o.bestMatch!.candidate.name,
        artistName: o.bestMatch!.candidate.artistName,
        albumName: o.bestMatch!.candidate.albumName,
        isrc: o.bestMatch!.candidate.isrc,
        score: o.bestMatch!.score,
        matchMethod: o.bestMatch!.matchMethod,
      },
    }));

  const needsConfirmation = outcomes
    .filter((o) => o.category === "needs_confirmation" && o.bestMatch)
    .map((o) => ({
      sourceIndex: o.source.sourceIndex,
      source: { title: o.source.title, artist: o.source.artist, isrc: o.source.isrc },
      cleanedTitle: o.cleanedTitle,
      bestCandidate: {
        catalogId: o.bestMatch!.candidate.id,
        name: o.bestMatch!.candidate.name,
        artistName: o.bestMatch!.candidate.artistName,
        albumName: o.bestMatch!.candidate.albumName,
        score: o.bestMatch!.score,
        versionConflict: o.bestMatch!.versionConflict,
        warnings: o.bestMatch!.warnings,
      },
      alternatives: o.alternatives.map((alt) => ({
        catalogId: alt.candidate.id,
        name: alt.candidate.name,
        artistName: alt.candidate.artistName,
        albumName: alt.candidate.albumName,
        score: alt.score,
        warnings: alt.warnings,
      })),
    }));

  const unmatched = outcomes
    .filter((o) => o.category === "unmatched")
    .map((o) => ({
      sourceIndex: o.source.sourceIndex,
      source: { title: o.source.title, artist: o.source.artist, isrc: o.source.isrc },
      cleanedTitle: o.cleanedTitle,
      reason: o.unmatchedReason ?? "not_found",
      closestCandidate: o.bestMatch
        ? {
            catalogId: o.bestMatch.candidate.id,
            name: o.bestMatch.candidate.name,
            artistName: o.bestMatch.candidate.artistName,
            score: o.bestMatch.score,
            playable: o.bestMatch.candidate.playable,
          }
        : undefined,
    }));

  return okResult(
    {
      storefront,
      detectedFormat,
      totalParsed: parsedTracks.length,
      skippedLines,
      counts: {
        high_confidence: highConfidence.length,
        needs_confirmation: needsConfirmation.length,
        unmatched: unmatched.length,
      },
      readyCatalogSongIds: Array.from(
        new Set(highConfidence.map((item) => item.matched.catalogId)),
      ),
      high_confidence: highConfidence,
      needs_confirmation: needsConfirmation,
      unmatched,
    },
    `Preview complete (${storefront}): ${highConfidence.length} high-confidence, ${needsConfirmation.length} need confirmation, ${unmatched.length} unmatched.`,
  );
}

export interface ImportExecuteArgs {
  playlist_name?: string;
  playlist_description?: string;
  target_playlist_id?: string;
  catalog_song_ids: string[];
  add_to_library?: boolean;
  skip_duplicates?: boolean;
}

export async function handleImportExecute(client: AmpApiClient, args: ImportExecuteArgs) {
  if (!args.target_playlist_id && !args.playlist_name?.trim()) {
    return errorResult(
      new Error("Provide either 'playlist_name' (to create a new playlist) or 'target_playlist_id'."),
    );
  }

  let candidateIds = args.catalog_song_ids.map((id) => id.trim()).filter(Boolean);
  const originalCount = candidateIds.length;

  if (args.skip_duplicates ?? true) {
    candidateIds = Array.from(new Set(candidateIds));
  }

  if (args.target_playlist_id) {
    let skippedExisting = 0;
    if (args.skip_duplicates ?? true) {
      const existingTracks = await client.getAllPlaylistTracks(args.target_playlist_id);
      const existingCatalogIds = new Set(
        existingTracks.map((t) => t.catalogId).filter((id): id is string => Boolean(id)),
      );
      const filtered = candidateIds.filter((id) => !existingCatalogIds.has(id));
      skippedExisting = candidateIds.length - filtered.length;
      candidateIds = filtered;
    }

    if (candidateIds.length > 0) {
      await client.addToPlaylist(
        args.target_playlist_id,
        candidateIds.map((id) => ({ id, type: "songs" })),
      );
    }

    if (args.add_to_library && candidateIds.length > 0) {
      await client.addToLibrary({ songIds: candidateIds });
    }

    return okResult(
      {
        mode: "append_existing",
        playlistId: args.target_playlist_id,
        addedCount: candidateIds.length,
        skippedDuplicates: originalCount - candidateIds.length,
        skippedExistingInPlaylist: skippedExisting,
        addedToLibrary: Boolean(args.add_to_library && candidateIds.length > 0),
      },
      `Appended ${candidateIds.length} song(s) to playlist ${args.target_playlist_id}.`,
    );
  }

  const playlist = await client.createPlaylist({
    name: args.playlist_name!.trim(),
    description: args.playlist_description?.trim(),
    tracks: candidateIds.map((id) => ({ id, type: "songs" })),
  });

  if (args.add_to_library && candidateIds.length > 0) {
    await client.addToLibrary({ songIds: candidateIds });
  }

  return okResult(
    {
      mode: "create_new",
      playlist,
      addedCount: candidateIds.length,
      skippedDuplicates: originalCount - candidateIds.length,
      addedToLibrary: Boolean(args.add_to_library && candidateIds.length > 0),
    },
    `Created playlist "${playlist.name}" (${playlist.id}) with ${candidateIds.length} song(s).`,
  );
}

export function registerImportTools(server: McpServer, ctx: ToolContext): void {
  server.tool(
    "import_playlist_preview",
    "Parse and match tracks from an external platform (Spotify, NetEase Cloud Music, QQ Music CSV/JSON/plain text or structured track list) against Apple Music in the user's storefront. Categorizes results into high_confidence, needs_confirmation (fuzzy/live/cover warnings), and unmatched (not found or unavailable in current region).",
    {
      raw_content: z
        .string()
        .optional()
        .describe("Raw CSV, JSON, or plain-text playlist export content."),
      tracks: z
        .array(
          z.object({
            title: z.string().trim().min(1),
            artist: z.string().trim().default(""),
            album: z.string().trim().optional(),
            isrc: z.string().trim().optional(),
            duration_ms: z.number().positive().optional(),
          }),
        )
        .max(200)
        .optional()
        .describe("Structured list of tracks (alternative to raw_content)."),
      format: z.enum(["auto", "csv", "json", "text"]).optional().default("auto"),
      text_order: z
        .enum(["auto", "artist-title", "title-artist"])
        .optional()
        .default("auto")
        .describe("Column order for plain-text lines like 'Artist - Title'."),
      storefront: z.string().trim().min(2).max(5).optional(),
    },
    async (args) => {
      try {
        const client = await ctx.getClient();
        return await handleImportPreview(client, args);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.tool(
    "import_playlist_execute",
    "Create a new Apple Music playlist or append to an existing playlist using confirmed catalog song IDs from import_playlist_preview.",
    {
      playlist_name: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .optional()
        .describe("Name for a newly created playlist (required if target_playlist_id is omitted)."),
      playlist_description: z.string().trim().max(1000).optional(),
      target_playlist_id: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe("Existing library playlist ID (p.XXXX) to append songs into instead of creating a new one."),
      catalog_song_ids: z
        .array(z.string().trim().min(1))
        .min(1)
        .max(500)
        .describe("Confirmed Apple Music catalog song IDs to write."),
      add_to_library: z
        .boolean()
        .optional()
        .default(false)
        .describe("If true, also add all imported songs to the user's Apple Music library."),
      skip_duplicates: z
        .boolean()
        .optional()
        .default(true)
        .describe("If true, deduplicate IDs and skip tracks already present in target_playlist_id."),
    },
    async (args) => {
      try {
        const client = await ctx.getClient();
        return await handleImportExecute(client, args);
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
