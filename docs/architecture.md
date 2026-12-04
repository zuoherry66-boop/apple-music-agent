# Architecture Overview

`apple-music-agent` is a local-first Monorepo that connects any MCP-compatible AI Agent to your personal Apple Music account without requiring a \$99/year Apple Developer membership.

## System Topology

```mermaid
flowchart LR
    subgraph Browser["Local Browser (Chrome / Chromium)"]
        AM["music.apple.com Web Player"]
        EXT["MV3 Extension (webRequest header capture)"]
        AM -->|"Authorization + Music-User-Token"| EXT
    end

    subgraph LocalHost["Local Machine"]
        AUTH["~/.config/apple-music-agent/auth.json (0600)"]
        SKILL["skills/apple-music-manager/SKILL.md"]
        AGENT["AI Agent (Claude / Cursor / Antigravity)"]
        MCP["@apple-music-agent/mcp-server (stdio)"]
        CORE["@apple-music-agent/core"]

        EXT -.->|"Copy / Download / 127.0.0.1 pairing sync"| AUTH
        SKILL --> AGENT
        AGENT <-->|"MCP JSON-RPC (stdio)"| MCP
        MCP --> CORE
        AUTH --> CORE
    end

    CORE <-->|"HTTPS (Origin + Referer + Tokens)"| AMP["amp-api.music.apple.com"]
```

## Safe Deletion Flow (Two-Step Confirmation)

```mermaid
sequenceDiagram
    participant U as User
    participant A as AI Agent
    participant M as MCP Server
    participant C as ConfirmationManager
    participant API as amp-api.music.apple.com

    U->>A: Remove duplicate tracks from playlist
    A->>M: remove_from_playlist(playlist_id, ids, confirm=false)
    M->>API: GET /v1/me/library/playlists/{id}/tracks
    API-->>M: Track metadata
    M->>C: issue(SHA-256 fingerprint, TTL=5m)
    C-->>M: confirmation_token (single-use)
    M-->>A: Dry-Run preview + warning + confirmation_token
    A-->>U: Present exact track list & ask for confirmation
    U->>A: Confirmed, delete them
    A->>M: remove_from_playlist(playlist_id, ids, confirm=true, confirmation_token)
    M->>C: consume(token, payload)
    C-->>M: Valid (fingerprint matches, unexpired, unused)
    M->>API: DELETE /v1/me/library/playlists/{id}/tracks?ids[library-songs]=...&mode=all&art[url]=f
    API-->>M: 204 No Content
    M-->>A: Deletion summary
```

## Verified `amp-api.music.apple.com` Endpoint Map

All endpoints are centralized in `packages/core/src/client/endpoints.ts`:

| Capability | Method & Endpoint | Notes |
| :--- | :--- | :--- |
| Auth & Storefront | `GET /v1/me/storefront` | Detects storefront (`cn`/`us`/`jp`) and default language |
| Catalog Search | `GET /v1/catalog/{sf}/search` | Supports `songs`, `albums`, `artists` |
| ISRC Lookup | `GET /v1/catalog/{sf}/songs?filter[isrc]=...` | Batched up to 25 ISRCs per request |
| Library Playlists | `GET /v1/me/library/playlists` | Paginated (`limit`, `offset`) |
| Playlist Tracks | `GET /v1/me/library/playlists/{id}/tracks?include=catalog` | Includes `catalogId` mapping |
| Library Songs | `GET /v1/me/library/songs` | Paginated |
| Recently Played | `GET /v1/me/recent/played/tracks` | Used for taste profiling |
| Create Playlist | `POST /v1/me/library/playlists` | Supports initial tracks in payload |
| Add to Playlist | `POST /v1/me/library/playlists/{id}/tracks` | Batched by 100 tracks |
| Add to Library | `POST /v1/me/library?ids[songs]=...&art[url]=f&platform=web` | Batched by 25 IDs |
| Favorite (Star) | `POST /v1/me/favorites?art[url]=f&ids[songs]=...&platform=web` | Live web player verified |
| Dislike / Clear | `PUT/DELETE /v1/me/ratings/{type}/{id}` & `DELETE /v1/me/favorites` | Handles both modern favorites and legacy ratings |
| Remove from Playlist | `DELETE /v1/me/library/playlists/{id}/tracks?ids[library-songs]=...&mode=all&art[url]=f` | Live web player verified; guarded by two-step confirmation |
| Remove from Library | `DELETE /v1/me/library/songs/{id}?art[url]=f` | Live web player verified; guarded by two-step confirmation |
