# @apple-music-agent/mcp-server

Model Context Protocol server for Apple Music, powered by the Apple Music Web
Player API (`amp-api.music.apple.com`). No Apple Developer account required —
it reuses your own local `music.apple.com` web session tokens.

This package is part of the
[apple-music-agent](https://github.com/zuoherry66-boop/apple-music-agent)
monorepo. Full documentation, quickstart, and the Chrome extension for
automatic token sync live in the [root README](https://github.com/zuoherry66-boop/apple-music-agent#readme).

## Install

```bash
npx -y @apple-music-agent/mcp-server
```

Or add it to your MCP client (Claude Code):

```bash
claude mcp add apple-music -- npx -y @apple-music-agent/mcp-server
```

Claude Desktop / Cursor (`mcpServers` config):

```json
{
  "mcpServers": {
    "apple-music": {
      "command": "npx",
      "args": ["-y", "@apple-music-agent/mcp-server"]
    }
  }
}
```

## Auth

Sign in at [music.apple.com](https://music.apple.com) and load the
`packages/chrome-extension/dist` unpacked extension from the repo — it
captures your session headers locally and syncs them to
`~/.config/apple-music-agent/auth.json`. See
[docs/auth-setup.md](https://github.com/zuoherry66-boop/apple-music-agent/blob/main/docs/auth-setup.md).

## Tools

14 strictly-typed tools: catalog search (keyword + ISRC), library and playlist
reading, recently played, playlist creation, library/playlist additions,
favorites/ratings, cross-platform import (Spotify / NetEase Cloud Music /
QQ Music), and safe deletion with mandatory two-step confirmation.

## License

[MIT](https://github.com/zuoherry66-boop/apple-music-agent/blob/main/LICENSE)
