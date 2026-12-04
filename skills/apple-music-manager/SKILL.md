---
name: apple-music-manager
description: >
  Orchestrate Apple Music search, playlist management, favorite/rating updates, cross-platform
  playlist migration (Spotify, NetEase Cloud Music, QQ Music), personalized AI playlist curation,
  and safe two-step library cleanup using the apple-music-agent MCP server.
---

# Apple Music Manager Skill

Use this skill whenever the user asks to manage their Apple Music library or playlists, migrate playlists from another music platform, discover or curate playlists in natural language, or clean up/deduplicate playlists and library songs via the `apple-music-agent` MCP tools.

---

## Global Rules & Prerequisites

1. **Verify auth on first error or new session**:
   - Call `check_auth_status` if you do not yet know the user's storefront (`cn`, `us`, `jp`, etc.) or if any tool returns `AUTH_EXPIRED` / `MISSING_CREDENTIALS`.
   - If `AUTH_EXPIRED` occurs, instruct the user to open `https://music.apple.com`, ensure they are signed in, and refresh credentials using the local Chrome extension (`Copy .env` / `Download auth.json` / `apple-music-mcp auth-sync`). Never ask the user to paste raw secrets into public logs or commit them.
2. **Never fabricate Apple Music IDs**:
   - Always obtain catalog song IDs (`songs`, numeric) from `search_catalog` or `import_playlist_preview`, and library IDs (`p.XXXX` / `i.XXXX`) from `get_library_playlists`, `get_playlist_tracks`, or `get_library_songs`.
3. **Respect regional availability**:
   - Only add tracks where `playable: true` (`playParams` present) in the user's current storefront. Explicitly inform the user when a requested track is unavailable in their region.

---

## Workflow 1: Cross-Platform Playlist Migration (Spotify / NetEase / QQ Music)

Follow this exact sequence when the user provides a CSV, JSON, plain-text track list, or song list exported from another music service:

1. **Check storefront**:
   - Call `check_auth_status` to confirm the user's active storefront.
2. **Preview & clean matches first (NEVER write blindly)**:
   - Call `import_playlist_preview` with `raw_content` (or structured `tracks`).
   - The tool automatically strips marketing suffixes (e.g., `Official MV`, `2023 Remastered`, `抖音热歌`, `电影主题曲`), prioritizes exact ISRC matches, and flags version mismatches (`Live`, `Remix`, `Cover/翻唱`, `Instrumental/伴奏`, `DJ`).
3. **Human-in-the-loop review for ambiguous items**:
   - Summarize counts clearly:
     - `high_confidence`: ready to import
     - `needs_confirmation`: fuzzy matches or version conflicts (e.g., source looks original, candidate is Live/Cover/Remix)
     - `unmatched`: not found or unavailable in current storefront
   - **If `needs_confirmation` is non-empty**: Present a concise table showing source track -> best candidate -> warning (plus top alternatives if available), and ask the user which candidates to include, swap, or skip.
   - Confirm target destination (create a new playlist with `playlist_name`, or append to an existing `target_playlist_id`, and whether `add_to_library` should be enabled).
4. **Execute & report**:
   - Call `import_playlist_execute` with the final confirmed `catalog_song_ids` (`skip_duplicates: true`).
   - Report:
     - Created/updated playlist name & ID
     - Total added tracks and duplicates skipped
     - Explicit list of skipped/unmatched tracks grouped by reason (`unavailable_in_storefront` vs `not_found`).

---

## Workflow 2: Natural-Language Personalized Recommendations

Follow this sequence when the user asks for a custom playlist based on mood, activity, genre, or their listening history (e.g., "Make a late-night coding playlist based on what I've been listening to lately"):

1. **Gather taste signals**:
   - Call `check_auth_status` to know the active storefront.
   - Call `get_recently_played` (e.g., `limit: 25`).
   - If the user mentions specific playlists (or wants recommendations grounded in their favorites), call `get_library_playlists` and `get_playlist_tracks` for the relevant playlist(s).
2. **Synthesize taste profile & candidate list**:
   - Briefly identify core preferences (dominant artists, genres, language mix, tempo/energy, era) and propose a balanced candidate list matching the user's natural-language prompt (e.g., 15–30 tracks mixing familiar anchors and fresh discoveries).
3. **Verify every track's playability in the current storefront**:
   - Call `search_catalog` (with `types: ["songs"]`) for every candidate track.
   - Filter out:
     - Songs with `playable: false`
     - Unintended versions (covers, karaoke, instrumental, or live versions unless specifically requested)
     - Duplicates already in the seed list (unless user asked to include favorites)
   - Replace dropped candidates until you meet the user's desired track count.
4. **Create playlist & summarize**:
   - Call `create_playlist` with a thoughtful `name`, `description`, and the verified `track_ids`.
   - Present the final tracklist grouped or annotated briefly with why it fits the user's taste, plus any notable candidates skipped because of regional licensing.

---

## Workflow 3: Safe Library & Playlist Cleanup (MANDATORY Safety Red Line)

Deleting music is irreversible. You **MUST** obey this two-step safety protocol without exception:

1. **Inspect & identify targets**:
   - For playlist cleanup or deduplication: call `get_playlist_tracks` (pass `analyze_duplicates: true` when finding duplicates).
   - For library cleanup: call `get_library_songs` to locate exact `library_song_ids` (`i.XXXX`).
2. **Step 1 — Dry-Run Preview (`confirm: false`)**:
   - Call `remove_from_playlist` or `remove_from_library` with `confirm: false`.
   - Do **NOT** pass `confirm: true` on the first call.
3. **Present exact deletion list & WAIT for user approval**:
   - Show the user the exact preview returned by the tool: track title, artist, album, `library_song_id`, and target playlist (if applicable).
   - Explicitly relay safety warnings:
     - For `remove_from_library`: warn that removing a song from the Apple Music Library **also removes it from all playlists containing that song**.
     - For `remove_from_playlist`: note that Apple Music removes matching occurrences (`mode=all`) of each library-song ID in that playlist.
   - Ask the user to explicitly confirm before proceeding. **STOP and wait for the user's reply.**
4. **Step 2 — Confirmed Execution (`confirm: true`)**:
   - Only after the user clearly approves, call `remove_from_playlist` or `remove_from_library` with:
     - Exact same `playlist_id` (if applicable) and `library_song_ids`
     - `confirm: true`
     - Exact `confirmation_token` returned from Step 1
   - If the user modifies which songs to delete, you MUST run a fresh dry-run (`confirm: false`) first — the token is cryptographically bound to the previewed IDs and will reject modified lists.
   - Report the final `removedCount` and any failed items.
