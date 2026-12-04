import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { analyzeDuplicates } from "@apple-music-agent/core";
import { z } from "zod";
import { errorResult, okResult, type ToolContext } from "./context.js";

export function registerLibraryTools(server: McpServer, ctx: ToolContext): void {
  server.tool(
    "get_library_playlists",
    "List playlists in the user's Apple Music library with pagination.",
    {
      limit: z.number().int().min(1).max(100).optional().default(25),
      offset: z.number().int().min(0).optional().default(0),
    },
    async (args) => {
      try {
        const client = await ctx.getClient();
        const result = await client.getLibraryPlaylists({
          limit: args.limit,
          offset: args.offset,
        });
        return okResult(result, `Fetched ${result.items.length} library playlists.`);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.tool(
    "get_playlist_tracks",
    "Fetch tracks in a specific library playlist with pagination, and optionally analyze duplicate tracks.",
    {
      playlist_id: z.string().trim().min(1).describe("Library playlist ID (e.g. p.XXXXXXXX)."),
      limit: z.number().int().min(1).max(100).optional().default(50),
      offset: z.number().int().min(0).optional().default(0),
      analyze_duplicates: z
        .boolean()
        .optional()
        .default(false)
        .describe("If true, analyze duplicates among the fetched tracks."),
    },
    async (args) => {
      try {
        const client = await ctx.getClient();
        const result = await client.getPlaylistTracks(args.playlist_id, {
          limit: args.limit,
          offset: args.offset,
          includeCatalog: true,
        });
        const duplicateReport = args.analyze_duplicates
          ? analyzeDuplicates(result.items)
          : undefined;
        return okResult(
          {
            playlistId: args.playlist_id,
            ...result,
            ...(duplicateReport ? { duplicateReport } : {}),
          },
          `Fetched ${result.items.length} tracks from playlist ${args.playlist_id}.`,
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.tool(
    "get_library_songs",
    "List songs saved in the user's Apple Music library with pagination.",
    {
      limit: z.number().int().min(1).max(100).optional().default(50),
      offset: z.number().int().min(0).optional().default(0),
    },
    async (args) => {
      try {
        const client = await ctx.getClient();
        const result = await client.getLibrarySongs({
          limit: args.limit,
          offset: args.offset,
        });
        return okResult(result, `Fetched ${result.items.length} library songs.`);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.tool(
    "get_recently_played",
    "Fetch the user's recently played tracks for music taste analysis and personalized recommendations.",
    {
      limit: z.number().int().min(1).max(30).optional().default(25),
      offset: z.number().int().min(0).optional().default(0),
    },
    async (args) => {
      try {
        const client = await ctx.getClient();
        const result = await client.getRecentlyPlayed({
          limit: args.limit,
          offset: args.offset,
        });
        return okResult(result, `Fetched ${result.items.length} recently played tracks.`);
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
