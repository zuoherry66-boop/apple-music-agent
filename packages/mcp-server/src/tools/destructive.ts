import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AmpApiClient, ConfirmationManager, LibraryTrack } from "@apple-music-agent/core";
import { z } from "zod";
import { errorResult, okResult, type ToolContext } from "./context.js";

export interface PlaylistRemovalInput {
  playlist_id: string;
  library_song_ids: string[];
  confirm: boolean;
  confirmation_token?: string;
}

export interface LibraryRemovalInput {
  library_song_ids: string[];
  confirm: boolean;
  confirmation_token?: string;
}

export async function handleRemoveFromPlaylist(
  client: AmpApiClient,
  confirmations: ConfirmationManager,
  args: PlaylistRemovalInput,
) {
  const uniqueIds = Array.from(new Set(args.library_song_ids.map((id) => id.trim()).filter(Boolean)));

  if (!args.confirm) {
    const allTracks = await client.getAllPlaylistTracks(args.playlist_id);
    const byId = new Map<string, LibraryTrack[]>();
    for (const track of allTracks) {
      const list = byId.get(track.id) ?? [];
      list.push(track);
      byId.set(track.id, list);
    }

    const preview = uniqueIds.map((id) => {
      const matched = byId.get(id);
      if (matched && matched.length > 0) {
        const first = matched[0]!;
        return {
          id,
          foundInPlaylist: true,
          occurrencesInPlaylist: matched.length,
          name: first.name,
          artistName: first.artistName,
          albumName: first.albumName,
        };
      }
      return {
        id,
        foundInPlaylist: false,
        occurrencesInPlaylist: 0,
        name: "(Not found in playlist)",
        artistName: "",
        albumName: "",
      };
    });

    const issued = confirmations.issue({
      operation: "remove_from_playlist",
      playlistId: args.playlist_id,
      targetIds: uniqueIds,
    });

    return okResult(
      {
        dryRun: true,
        operation: "remove_from_playlist",
        playlistId: args.playlist_id,
        tracksToRemove: preview,
        confirmation_token: issued.token,
        expiresAt: issued.expiresAt,
        warning:
          "Apple Music removes all matching occurrences (mode=all) of each library-song ID from this playlist. Show the preview list above to the user and ask for explicit confirmation before calling again with confirm=true and this confirmation_token.",
      },
      `Dry-run preview ready: ${uniqueIds.length} track ID(s) queued for removal from playlist ${args.playlist_id}. Awaiting user confirmation.`,
    );
  }

  if (!args.confirmation_token) {
    return errorResult(
      new Error(
        "Missing confirmation_token. You must run remove_from_playlist with confirm=false first, present the track list to the user, and pass the returned confirmation_token with confirm=true.",
      ),
    );
  }

  const check = confirmations.consume(args.confirmation_token, {
    operation: "remove_from_playlist",
    playlistId: args.playlist_id,
    targetIds: uniqueIds,
  });

  if (!check.ok) {
    return errorResult(new Error(`${check.reason}: ${check.message}`));
  }

  const results = await client.removeFromPlaylist(args.playlist_id, uniqueIds);
  const removedCount = results.filter((r) => r.removed).length;

  return okResult(
    {
      dryRun: false,
      operation: "remove_from_playlist",
      playlistId: args.playlist_id,
      removedCount,
      failedCount: results.length - removedCount,
      results,
    },
    `Removed ${removedCount}/${results.length} track(s) from playlist ${args.playlist_id}.`,
  );
}

export async function handleRemoveFromLibrary(
  client: AmpApiClient,
  confirmations: ConfirmationManager,
  args: LibraryRemovalInput,
) {
  const uniqueIds = Array.from(new Set(args.library_song_ids.map((id) => id.trim()).filter(Boolean)));

  if (!args.confirm) {
    const preview = await Promise.all(
      uniqueIds.map(async (id) => {
        const track = await client.getLibrarySongById(id);
        if (track) {
          return {
            id,
            foundInLibrary: true,
            name: track.name,
            artistName: track.artistName,
            albumName: track.albumName,
          };
        }
        return {
          id,
          foundInLibrary: false,
          name: "(Metadata unavailable or not found in library)",
          artistName: "",
          albumName: "",
        };
      }),
    );

    const issued = confirmations.issue({
      operation: "remove_from_library",
      targetIds: uniqueIds,
    });

    return okResult(
      {
        dryRun: true,
        operation: "remove_from_library",
        tracksToRemove: preview,
        confirmation_token: issued.token,
        expiresAt: issued.expiresAt,
        warning:
          "WARNING: Deleting songs from your Apple Music Library will ALSO remove them from any playlists that contain them. Present this exact list to the user and get explicit confirmation before re-invoking with confirm=true and this confirmation_token.",
      },
      `Dry-run preview ready: ${uniqueIds.length} library song(s) queued for permanent removal from library. Awaiting user confirmation.`,
    );
  }

  if (!args.confirmation_token) {
    return errorResult(
      new Error(
        "Missing confirmation_token. You must run remove_from_library with confirm=false first, present the track list to the user, and pass the returned confirmation_token with confirm=true.",
      ),
    );
  }

  const check = confirmations.consume(args.confirmation_token, {
    operation: "remove_from_library",
    targetIds: uniqueIds,
  });

  if (!check.ok) {
    return errorResult(new Error(`${check.reason}: ${check.message}`));
  }

  const results = await client.removeFromLibrary(uniqueIds);
  const removedCount = results.filter((r) => r.removed).length;

  return okResult(
    {
      dryRun: false,
      operation: "remove_from_library",
      removedCount,
      failedCount: results.length - removedCount,
      results,
    },
    `Deleted ${removedCount}/${results.length} song(s) from Apple Music library.`,
  );
}

export function registerDestructiveTools(server: McpServer, ctx: ToolContext): void {
  server.tool(
    "remove_from_playlist",
    "Remove tracks from a library playlist with mandatory Two-Step Confirmation. ALWAYS call first with confirm=false to get a dry-run preview and confirmation_token, present the list to the user, and only call with confirm=true after explicit user approval.",
    {
      playlist_id: z.string().trim().min(1).describe("Library playlist ID (e.g. p.XXXX)."),
      library_song_ids: z
        .array(z.string().trim().min(1))
        .min(1)
        .max(100)
        .describe("Library song IDs (e.g. i.XXXX) returned by get_playlist_tracks."),
      confirm: z
        .boolean()
        .optional()
        .default(false)
        .describe("Must be false for dry-run preview; set true only with a valid confirmation_token after user confirmation."),
      confirmation_token: z
        .string()
        .trim()
        .optional()
        .describe("Single-use token returned by the dry-run preview."),
    },
    async (args) => {
      try {
        const client = await ctx.getClient();
        return await handleRemoveFromPlaylist(client, ctx.confirmations, args);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.tool(
    "remove_from_library",
    "Delete songs from the user's Apple Music library with mandatory Two-Step Confirmation. ALWAYS call first with confirm=false to preview tracks and obtain a confirmation_token, warn the user that library deletion also removes songs from playlists, and only call with confirm=true after explicit approval.",
    {
      library_song_ids: z
        .array(z.string().trim().min(1))
        .min(1)
        .max(100)
        .describe("Library song IDs (e.g. i.XXXX) returned by get_library_songs or get_playlist_tracks."),
      confirm: z
        .boolean()
        .optional()
        .default(false)
        .describe("Must be false for dry-run preview; set true only with a valid confirmation_token after user confirmation."),
      confirmation_token: z
        .string()
        .trim()
        .optional()
        .describe("Single-use token returned by the dry-run preview."),
    },
    async (args) => {
      try {
        const client = await ctx.getClient();
        return await handleRemoveFromLibrary(client, ctx.confirmations, args);
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
