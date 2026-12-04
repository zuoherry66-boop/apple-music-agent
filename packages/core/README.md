# @apple-music-agent/core

Apple Music `amp-api` client, track matching/cleaning, deduplication, and
safety confirmation core for
[apple-music-agent](https://github.com/zuoherry66-boop/apple-music-agent).

This is a library package — most users want the MCP server
([@apple-music-agent/mcp-server](https://www.npmjs.com/package/@apple-music-agent/mcp-server))
instead. See the [root README](https://github.com/zuoherry66-boop/apple-music-agent#readme)
for documentation.

## What's inside

- `client/` — typed `amp-api.music.apple.com` client with auth, retries, and
  storefront detection
- `matching/` — cross-platform playlist parsers (Spotify / NetEase Cloud
  Music / QQ Music), title cleaner, version detector, ISRC-first scorer,
  deduplicator
- `safety/` — two-step delete confirmation (single-use, payload-bound
  `confirmation_token`, 5-minute TTL)
- `auth/` — local credential loading from `~/.config/apple-music-agent/auth.json`

## License

[MIT](https://github.com/zuoherry66-boop/apple-music-agent/blob/main/LICENSE)
