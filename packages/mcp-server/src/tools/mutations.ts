import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { errorResult, okResult, type ToolContext } from "./context.js";

export function registerMutationTools(server: McpServer, ctx: ToolContext): void {
  server.tool(
    "create_playlist",
    "Create a new playlist in the user's Apple Music library, optionally seeded with initial catalog or library track IDs.",
    {
      name: z.string().trim().min(1).max(200).describe("Playlist name."),
      description: z.string().trim().max(1000).optional().describe("Optional playlist description."),
      track_ids: z
        .array(z.string().trim().min(1))
        .max(500)
        .optional()
        .describe("Optional initial track IDs to add when creating the playlist."),
      track_type: z
        .enum(["songs", "library-songs"])
        .optional()
        .default("songs")
        .describe("Type of track IDs provided (defaults to catalog 'songs')."),
    },
    async (args) => {
      try {
        const client = await ctx.getClient();
        const tracks = args.track_ids?.map((id) => ({ id, type: args.track_type }));
        const playlist = await client.createPlaylist({
          name: args.name,
          description: args.description,
          tracks,
        });
        return okResult(
          { playlist, initialTracksAdded: tracks?.length ?? 0 },
          `Created playlist "${playlist.name}" (${playlist.id}).`,
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.tool(
    "add_to_library",
    "Add catalog songs, albums, or playlists to the user's Apple Music library.",
    {
      song_ids: z.array(z.string().trim().min(1)).max(100).optional(),
      album_ids: z.array(z.string().trim().min(1)).max(50).optional(),
      playlist_ids: z.array(z.string().trim().min(1)).max(25).optional(),
    },
    async (args) => {
      try {
        if (!args.song_ids?.length && !args.album_ids?.length && !args.playlist_ids?.length) {
          return errorResult(
            new Error("Provide at least one of song_ids, album_ids, or playlist_ids."),
          );
        }
        const client = await ctx.getClient();
        await client.addToLibrary({
          songIds: args.song_ids,
          albumIds: args.album_ids,
          playlistIds: args.playlist_ids,
        });
        return okResult(
          {
            addedSongs: args.song_ids?.length ?? 0,
            addedAlbums: args.album_ids?.length ?? 0,
            addedPlaylists: args.playlist_ids?.length ?? 0,
          },
          "Successfully added requested items to Apple Music library.",
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.tool(
    "add_to_playlist",
    "Append songs to an existing editable playlist in the user's Apple Music library.",
    {
      playlist_id: z.string().trim().min(1).describe("Target library playlist ID (e.g. p.XXXX)."),
      track_ids: z
        .array(z.string().trim().min(1))
        .min(1)
        .max(500)
        .describe("Catalog song IDs or library-song IDs to append."),
      track_type: z
        .enum(["songs", "library-songs"])
        .optional()
        .default("songs")
        .describe("Type of track IDs (defaults to catalog 'songs')."),
    },
    async (args) => {
      try {
        const client = await ctx.getClient();
        const result = await client.addToPlaylist(
          args.playlist_id,
          args.track_ids.map((id) => ({ id, type: args.track_type })),
        );
        return okResult(
          { playlistId: args.playlist_id, ...result },
          `Added ${result.addedCount} track(s) to playlist ${args.playlist_id}.`,
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.tool(
    "set_favorite",
    "Mark a song as Favorite (star/love), Dislike (suggest less), or Clear its favorite/rating state.",
    {
      id: z.string().trim().min(1).describe("Catalog song ID (numeric) or library song ID (i.XXXX)."),
      action: z
        .enum(["favorite", "dislike", "clear"])
        .describe("'favorite' = Star/Love, 'dislike' = Suggest Less (-1), 'clear' = remove favorite/rating."),
      resource_type: z
        .enum(["songs", "library-songs"])
        .optional()
        .describe("Optional explicit resource type. Auto-detected from ID prefix ('i.' -> library-songs) when omitted."),
    },
    async (args) => {
      try {
        const client = await ctx.getClient();
        const result = await client.setFavorite({
          id: args.id,
          action: args.action,
          resourceType: args.resource_type,
        });
        return okResult(
          result,
          `Updated '${args.action}' status for ${result.resourceType}/${result.id}.`,
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
