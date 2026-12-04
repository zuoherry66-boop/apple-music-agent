import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AmpApiClient, ConfirmationManager } from "@apple-music-agent/core";
import { AppleMusicError } from "@apple-music-agent/core";

export interface ToolContext {
  getClient: () => Promise<AmpApiClient>;
  confirmations: ConfirmationManager;
}

export interface ToolResponse {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

export function okResult(data: unknown, summary?: string): ToolResponse {
  const payload = summary ? { summary, ...((typeof data === "object" && data !== null ? data : { data }) as Record<string, unknown>) } : data;
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export function errorResult(error: unknown): ToolResponse {
  if (error instanceof AppleMusicError) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              error: error.code,
              status: error.status,
              message: error.message,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify(
          {
            error: "INTERNAL_ERROR",
            message: error instanceof Error ? error.message : String(error),
          },
          null,
          2,
        ),
      },
    ],
  };
}

export type ToolRegistrar = (server: McpServer, ctx: ToolContext) => void;
