import type { SourceTrackInput } from "./scorer.js";

export type PlaylistInputFormat = "auto" | "csv" | "json" | "text";
export type PlainTextOrder = "auto" | "artist-title" | "title-artist";

export interface ParsePlaylistOptions {
  format?: PlaylistInputFormat;
  textOrder?: PlainTextOrder;
}

export interface ParsedPlaylistResult {
  detectedFormat: "csv" | "json" | "text";
  tracks: SourceTrackInput[];
  skippedLines: string[];
}

const TITLE_KEYS = ["track name", "title", "song", "song name", "name", "track", "歌名", "歌曲", "歌曲名", "曲名"];
const ARTIST_KEYS = ["artist name(s)", "artist name", "artists", "artist", "singer", "歌手", "艺人", "演唱者"];
const ALBUM_KEYS = ["album name", "album", "专辑", "专辑名", "唱片"];
const ISRC_KEYS = ["isrc", "track isrc", "isrc code"];
const DURATION_KEYS = ["duration (ms)", "duration_ms", "durationms", "duration", "时长", "长度"];

function stripBom(content: string): string {
  return content.replace(/^\uFEFF/, "");
}

function parseDurationToMs(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    // Heuristic: values under 3600 are likely seconds rather than milliseconds.
    return raw < 3600 ? Math.round(raw * 1000) : Math.round(raw);
  }
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    return num < 3600 ? num * 1000 : num;
  }

  const mmss = trimmed.match(/^(\d{1,2}):(\d{2})(?:\.(\d+))?$/);
  if (mmss) {
    const mins = Number(mmss[1]);
    const secs = Number(mmss[2]);
    return (mins * 60 + secs) * 1000;
  }

  return undefined;
}

function parseCsvRows(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i]!;
    const next = content[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

function findHeaderIndex(headers: string[], candidates: string[]): number {
  const normalized = headers.map((h) => h.trim().toLowerCase());
  for (const key of candidates) {
    const idx = normalized.indexOf(key);
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseCsvPlaylist(content: string): ParsedPlaylistResult {
  const rows = parseCsvRows(stripBom(content));
  const skippedLines: string[] = [];
  if (rows.length < 2) {
    return { detectedFormat: "csv", tracks: [], skippedLines: rows.map((r) => r.join(",")) };
  }

  const headers = rows[0]!;
  const titleIdx = findHeaderIndex(headers, TITLE_KEYS);
  const artistIdx = findHeaderIndex(headers, ARTIST_KEYS);
  const albumIdx = findHeaderIndex(headers, ALBUM_KEYS);
  const isrcIdx = findHeaderIndex(headers, ISRC_KEYS);
  const durationIdx = findHeaderIndex(headers, DURATION_KEYS);

  const tracks: SourceTrackInput[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i]!;
    const title = (titleIdx >= 0 ? cols[titleIdx] : cols[0])?.trim() ?? "";
    const artist = (artistIdx >= 0 ? cols[artistIdx] : cols[1])?.trim() ?? "";

    if (!title) {
      skippedLines.push(cols.join(","));
      continue;
    }

    tracks.push({
      title,
      artist,
      album: albumIdx >= 0 ? cols[albumIdx]?.trim() || undefined : undefined,
      isrc: isrcIdx >= 0 ? cols[isrcIdx]?.trim().toUpperCase() || undefined : undefined,
      durationMs: durationIdx >= 0 ? parseDurationToMs(cols[durationIdx]) : undefined,
      sourceIndex: i - 1,
    });
  }

  return { detectedFormat: "csv", tracks, skippedLines };
}

function pickField(obj: Record<string, unknown>, keys: string[]): unknown {
  const entries = Object.entries(obj);
  for (const key of keys) {
    const found = entries.find(([k]) => k.trim().toLowerCase() === key);
    if (found && found[1] !== undefined && found[1] !== null && found[1] !== "") {
      return found[1];
    }
  }
  return undefined;
}

function extractArtistString(raw: unknown): string {
  if (typeof raw === "string") return raw.trim();
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === "string") return item.trim();
        if (item && typeof item === "object" && "name" in item) {
          return String((item as { name: unknown }).name ?? "").trim();
        }
        return "";
      })
      .filter(Boolean)
      .join(", ");
  }
  if (raw && typeof raw === "object" && "name" in raw) {
    return String((raw as { name: unknown }).name ?? "").trim();
  }
  return "";
}

function parseJsonPlaylist(content: string): ParsedPlaylistResult {
  const parsed = JSON.parse(stripBom(content)) as unknown;
  let items: unknown[] = [];

  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.tracks)) {
      items = obj.tracks;
    } else if (Array.isArray(obj.songs)) {
      items = obj.songs;
    } else if (Array.isArray(obj.items)) {
      items = obj.items;
    } else if (
      obj.playlist &&
      typeof obj.playlist === "object" &&
      Array.isArray((obj.playlist as Record<string, unknown>).tracks)
    ) {
      items = (obj.playlist as Record<string, unknown>).tracks as unknown[];
    }
  }

  const tracks: SourceTrackInput[] = [];
  const skippedLines: string[] = [];

  items.forEach((rawItem, idx) => {
    if (!rawItem || typeof rawItem !== "object") {
      skippedLines.push(String(rawItem));
      return;
    }
    const container = rawItem as Record<string, unknown>;
    const record =
      container.track && typeof container.track === "object"
        ? (container.track as Record<string, unknown>)
        : container;

    const titleRaw = pickField(record, TITLE_KEYS);
    const artistRaw = pickField(record, ARTIST_KEYS);
    const albumRaw = pickField(record, ALBUM_KEYS);
    const isrcRaw =
      pickField(record, ISRC_KEYS) ??
      (record.external_ids && typeof record.external_ids === "object"
        ? (record.external_ids as Record<string, unknown>).isrc
        : undefined);
    const durationRaw = pickField(record, DURATION_KEYS);

    const title = typeof titleRaw === "string" ? titleRaw.trim() : "";
    if (!title) {
      skippedLines.push(JSON.stringify(rawItem).slice(0, 120));
      return;
    }

    const album =
      typeof albumRaw === "string"
        ? albumRaw.trim()
        : albumRaw && typeof albumRaw === "object" && "name" in albumRaw
          ? String((albumRaw as { name: unknown }).name ?? "").trim()
          : undefined;

    tracks.push({
      title,
      artist: extractArtistString(artistRaw),
      album: album || undefined,
      isrc: typeof isrcRaw === "string" && isrcRaw.trim() ? isrcRaw.trim().toUpperCase() : undefined,
      durationMs: parseDurationToMs(durationRaw),
      sourceIndex: idx,
    });
  });

  return { detectedFormat: "json", tracks, skippedLines };
}

function parsePlainTextPlaylist(
  content: string,
  textOrder: PlainTextOrder = "auto",
): ParsedPlaylistResult {
  const lines = stripBom(content)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  const tracks: SourceTrackInput[] = [];
  const skippedLines: string[] = [];

  lines.forEach((rawLine, idx) => {
    // Strip leading numbering like "1. ", "02) ", "3、"
    const line = rawLine.replace(/^\d+\s*[.)、:]\s*/, "").trim();
    if (!line) {
      skippedLines.push(rawLine);
      return;
    }

    const separatorMatch = line.match(/^(.+?)\s+(?:[-–—|/])\s+(.+)$/) ?? line.match(/^(.+?)\t+(.+)$/);
    if (!separatorMatch || !separatorMatch[1] || !separatorMatch[2]) {
      // Single-column song title without artist
      tracks.push({
        title: line,
        artist: "",
        sourceIndex: idx,
      });
      return;
    }

    const left = separatorMatch[1].trim();
    const right = separatorMatch[2].trim();

    if (textOrder === "title-artist") {
      tracks.push({ title: left, artist: right, sourceIndex: idx });
    } else {
      // Default & auto: "Artist - Title" is the dominant cross-platform export convention.
      tracks.push({ title: right, artist: left, sourceIndex: idx });
    }
  });

  return { detectedFormat: "text", tracks, skippedLines };
}

function detectFormat(content: string): "csv" | "json" | "text" {
  const trimmed = stripBom(content).trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      JSON.parse(trimmed);
      return "json";
    } catch {
      // Fall through
    }
  }

  const firstLine = trimmed.split(/\r?\n/, 1)[0] ?? "";
  if (firstLine.includes(",")) {
    const cells = firstLine.split(",").map((c) => c.replace(/^"|"$/g, "").trim().toLowerCase());
    const hasKnownHeader =
      cells.some((c) => TITLE_KEYS.includes(c)) || cells.some((c) => ARTIST_KEYS.includes(c));
    if (hasKnownHeader) {
      return "csv";
    }
  }

  return "text";
}

export function parseExternalPlaylist(
  content: string,
  options: ParsePlaylistOptions = {},
): ParsedPlaylistResult {
  const format = options.format && options.format !== "auto" ? options.format : detectFormat(content);

  if (format === "json") {
    return parseJsonPlaylist(content);
  }
  if (format === "csv") {
    return parseCsvPlaylist(content);
  }
  return parsePlainTextPlaylist(content, options.textOrder ?? "auto");
}
