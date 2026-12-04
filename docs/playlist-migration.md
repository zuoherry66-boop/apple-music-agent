# Cross-Platform Playlist Migration Guide

`apple-music-agent` can parse and migrate playlists exported from **Spotify**, **NetEase Cloud Music (网易云音乐)**, **QQ Music (QQ 音乐)**, or any custom track list.

## Supported Input Formats

### 1. CSV (Recommended — Preserves ISRC for 100% Exact Matching)

Exported from tools such as **Exportify** (Spotify), **TuneMyMusic**, or **Soundiiz**.

Recognized column headers (case-insensitive, English & Chinese):
* **Title**: `Track Name`, `Title`, `Song`, `Song Name`, `Name`, `歌名`, `歌曲`, `歌曲名`
* **Artist**: `Artist Name(s)`, `Artist Name`, `Artist`, `Artists`, `Singer`, `歌手`, `艺人`
* **Album**: `Album Name`, `Album`, `专辑`
* **ISRC**: `ISRC`, `Track ISRC`
* **Duration**: `Duration (ms)`, `Duration`, `时长` (supports ms, seconds, or `mm:ss`)

Example:
```csv
Track Name,Artist Name(s),Album Name,ISRC,Duration (ms)
Blinding Lights,The Weeknd,After Hours,USUG11904206,200040
晴天,周杰伦,叶惠美,,04:29
```

### 2. JSON

Supports flat arrays, Spotify Web API dumps (`{ items: [{ track: { ... } }] }`), NetEase/QQ script exports (`{ playlist: { tracks: [...] } }`), or `{ songs: [...] }`.

### 3. Plain Text

Lines formatted as `Artist - Title` (default), `Title - Artist` (specify `text_order: "title-artist"`), `Artist / Title`, or tab-separated lists. Leading numbering (`1. `, `02) `, `3、`) and `#` comment lines are stripped automatically.

```text
# Late Night Favorites
1. 周杰伦 - 晴天 (官方完整版)
2. The Weeknd - Blinding Lights
3. RADWIMPS - スパークル (movie ver.)
```

---

## How Smart Cleaning & Matching Works

1. **Noise Stripping**: Automatically removes marketing/packaging noise such as `(Official MV)`, `[HD]`, `(2023 Remastered)`, `(抖音热歌)`, `(电影《xxx》主题曲)` before querying Apple Music.
2. **Version Detection**: Distinguishes studio originals from `Live`, `Remix`, `Acoustic`, `Cover / 翻唱`, `Instrumental / 伴奏`, `Karaoke`, and `DJ` editions.
   * If the source track appears to be an original recording, any `Live` / `Cover` / `Remix` candidate is penalized and routed to **`needs_confirmation`** with a clear warning so it is never silently imported by mistake.
3. **Three-Bucket Preview**:
   * `high_confidence` (score >= 0.85, playable, no version conflict): Ready for one-click import.
   * `needs_confirmation` (0.55 <= score < 0.85, or version conflict): Presented to you with top alternatives for human approval.
   * `unmatched`: Either not found or unavailable (`playable: false`) in your Apple Music storefront.
4. **Deduplication**: Automatically removes duplicate IDs and skips tracks already present when appending to an existing playlist.
