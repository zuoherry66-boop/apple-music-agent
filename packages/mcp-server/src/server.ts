import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  AmpApiClient,
  ConfirmationManager,
  loadCredentials,
  type LoadCredentialsOptions,
} from "@apple-music-agent/core";
import { registerAuthTools } from "./tools/auth.js";
import { registerCatalogTools } from "./tools/catalog.js";
import type { ToolContext } from "./tools/context.js";
import { registerDestructiveTools } from "./tools/destructive.js";
import { registerImportTools } from "./tools/import.js";
import { registerLibraryTools } from "./tools/library.js";
import { registerMutationTools } from "./tools/mutations.js";

export interface CreateAppleMusicServerOptions {
  credentialsOptions?: LoadCredentialsOptions;
  clientFactory?: () => Promise<AmpApiClient>;
  confirmations?: ConfirmationManager;
}

export function createAppleMusicMcpServer(options: CreateAppleMusicServerOptions = {}): McpServer {
  const server = new McpServer({
    name: "apple-music-agent",
    version: "0.1.0",
  });

  const confirmations = options.confirmations ?? new ConfirmationManager();

  const getClient =
    options.clientFactory ??
    (async () => {
      // Reload credentials on demand so refreshed auth.json takes effect without restarting the MCP server.
      const credentials = await loadCredentials(options.credentialsOptions);
      return new AmpApiClient({ credentials });
    });

  const ctx: ToolContext = {
    getClient,
    confirmations,
  };

  registerAuthTools(server, ctx);
  registerCatalogTools(server, ctx);
  registerLibraryTools(server, ctx);
  registerMutationTools(server, ctx);
  registerDestructiveTools(server, ctx);
  registerImportTools(server, ctx);

  return server;
}
