#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  DEFAULT_SYNC_PORT,
  runAuthSyncServer,
  startBackgroundSyncServer,
} from "./auth-sync-server.js";
import { createAppleMusicMcpServer } from "./server.js";

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args[0] === "auth-sync") {
    const portFlagIndex = args.indexOf("--port");
    const port =
      portFlagIndex >= 0 && args[portFlagIndex + 1]
        ? Number.parseInt(args[portFlagIndex + 1]!, 10)
        : DEFAULT_SYNC_PORT;
    const skipVerify = args.includes("--skip-verify");
    await runAuthSyncServer({ port, skipVerify });
    return;
  }

  // Start lightweight localhost sync listener for zero-terminal Chrome extension auto-sync
  // unless explicitly disabled via APPLE_MUSIC_DISABLE_LOCAL_SYNC=1.
  let syncHandle: Awaited<ReturnType<typeof startBackgroundSyncServer>> = null;
  if (process.env.APPLE_MUSIC_DISABLE_LOCAL_SYNC !== "1") {
    const rawPort = Number.parseInt(process.env.APPLE_MUSIC_SYNC_PORT ?? "", 10);
    const port = Number.isInteger(rawPort) && rawPort >= 1024 ? rawPort : DEFAULT_SYNC_PORT;
    syncHandle = await startBackgroundSyncServer({
      port,
      secret: process.env.APPLE_MUSIC_SYNC_SECRET,
    });
  }

  const cleanup = () => {
    void syncHandle?.close();
  };
  process.once("SIGINT", cleanup);
  process.once("SIGTERM", cleanup);

  const server = createAppleMusicMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("[apple-music-mcp] Fatal error:", error);
  process.exit(1);
});
