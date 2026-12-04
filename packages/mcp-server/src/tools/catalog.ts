import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { errorResult, okResult, type ToolContext } from "./context.js";

export function registerCatalogTools(server: McpServer, ctx: ToolContext): void {
  server.tool(
    "search_catalog",
    "Search the Apple Music catalog by keyword or exact ISRC codes in the user's storefront. Supports filtering songs, albums, and artists, and indicates whether each song is playable in the current region.",
    {
      term: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe("Search query (song title, artist, album). Required unless isrcs is provided."),
      isrcs: z
        .array(z.string().trim().min(1))
        .max(25)
        .optional()
        .describe("Optional list of ISRC codes for exact song lookup (takes precedence over term)."),
      types: z
        .array(z.enum(["songs", "albums", "artists"]))
        .min(1)
        .optional()
        .default(["songs"])
        .describe("Resource types to return: songs, albums, and/or artists."),
      limit: z.number().int().min(1).max(25).optional().default(10),
      offset: z.number().int().min(0).optional().default(0),
      storefront: z
        .string()
        .trim()
        .min(2)
        .max(5)
        .optional()
        .describe("Optional storefront override (e.g. us, cn, jp). Defaults to account storefront."),
    },
    async (args) => {
      try {
        if (!args.term && (!args.isrcs || args.isrcs.length === 0)) {
          return errorResult(new Error("Provide either 'term' or 'isrcs' to search the catalog."));
        }
        const client = await ctx.getClient();
        const result = await client.searchCatalog({
          term: args.term,
          isrcs: args.isrcs,
          types: args.types,
          limit: args.limit,
          offset: args.offset,
          storefront: args.storefront,
        });
        return okResult(
          result,
          `Found ${result.songs.length} songs, ${result.albums.length} albums, ${result.artists.length} artists in storefront '${result.storefront}'.`,
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
