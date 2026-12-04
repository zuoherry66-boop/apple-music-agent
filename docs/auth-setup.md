# Credential & Chrome Extension Setup Guide

`apple-music-agent` authenticates using the same two session headers that Apple Music's own Web Player (`https://music.apple.com`) sends to `https://amp-api.music.apple.com`:

1. `APPLE_MUSIC_BEARER_TOKEN` — JWT sent in `Authorization: Bearer <token>`
2. `APPLE_MUSIC_USER_TOKEN` — User session token sent in `Music-User-Token`

> **Security Warning**: Treat both tokens like passwords. Never commit `.env` or `auth.json` to Git, and **do not upload the token-capture Chrome extension to the Chrome Web Store** — load it locally as an unpacked developer extension only.

---

## Method 1: Local Chrome Extension (Recommended)

### Step 1: Build the Extension

```bash
npm install
npm run build
```

This generates the unpacked extension bundle in `packages/chrome-extension/dist/`.

### Step 2: Load Unpacked in Chrome / Edge / Arc / Brave

1. Open `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the directory: `packages/chrome-extension/dist`

### Step 3: Capture Tokens on Apple Music Web

1. Open [https://music.apple.com](https://music.apple.com) and sign in with your Apple Account.
2. Browse your Library or Home page briefly so the Web Player sends a request to `amp-api.music.apple.com`.
3. The extension badge turns green (`ON`). Click the extension icon and press **Verify Connection** to confirm your storefront (e.g., `cn`, `us`, `jp`).

### Step 4: Save Credentials Locally (Zero-Terminal Auto-Sync)

* **Option A — Automatic Silent Sync (Default, Easiest)**:
  1. As long as your AI client (Claude Desktop / Cursor / Antigravity) has `apple-music-agent` configured and running, the MCP server listens on `http://127.0.0.1:48123` (accepting only `chrome-extension://` origins).
  2. When you browse `https://music.apple.com`, the extension automatically syncs your credentials to `~/.config/apple-music-agent/auth.json` (`0600` permissions) — the badge turns green **`OK`** and the popup displays **`MCP Online :48123`**.
  3. You can also click **Sync to Local MCP Now** manually at any time — no terminal or pairing code required.

* **Option B — Download `auth.json` (Offline / Zero localhost)**:
  1. Click **Download auth.json** in the popup.
  2. Move it into place:
     ```bash
     mkdir -p ~/.config/apple-music-agent
     mv ~/Downloads/auth.json ~/.config/apple-music-agent/auth.json
     chmod 600 ~/.config/apple-music-agent/auth.json
     ```

* **Option C — Copy `.env`**:
  1. Click **Copy .env** in the popup and paste into your MCP client `env` block or a local `.env` file.

---

## Method 2: Manual Capture via Browser DevTools (No Extension Required)

1. Open `https://music.apple.com` in Chrome/Safari/Firefox and sign in.
2. Open **DevTools -> Network** and filter by `amp-api`.
3. Click any request to `https://amp-api.music.apple.com/v1/...`.
4. Under **Request Headers**, copy:
   * `authorization` (without the `Bearer ` prefix) -> `bearerToken`
   * `music-user-token` -> `userToken`
5. Save them to `~/.config/apple-music-agent/auth.json`:

```json
{
  "bearerToken": "eyJhbGciOiJFUzI1NiIs...",
  "userToken": "Ao9x...",
  "storefront": ""
}
```

Leave `"storefront"` empty to auto-detect your account region via `/v1/me/storefront`.

---

## Refreshing Expired Tokens

If an AI tool returns `AUTH_EXPIRED` (HTTP `401`/`403`), reopen `https://music.apple.com`, reload the page while signed in, and re-sync via the extension. The MCP server reloads `auth.json` automatically on each request — no need to restart your AI client!
