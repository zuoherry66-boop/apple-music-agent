import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { errorResult, okResult, type ToolContext } from "./context.js";

export function registerAuthTools(server: McpServer, ctx: ToolContext): void {
  server.tool(
    "check_auth_status",
    "Verify that Apple Music Bearer Token and Music-User-Token are valid and detect the account's current storefront region (e.g. cn, us, jp).",
    {},
    async () => {
      try {
        const client = await ctx.getClient();
        const status = await client.checkAuthStatus();
        return okResult(
          status,
          `Authenticated with Apple Music (${status.storefrontName} [${status.storefront}]).`,
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
