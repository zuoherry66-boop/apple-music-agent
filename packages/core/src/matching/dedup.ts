import { cleanArtistName, cleanTrackTitle, normalizeText } from "./cleaner.js";

export interface DeduplicatableTrack {
  id: string;
  name: string;
  artistName: string;
  durationInMillis?: number;
  catalogId?: string;
  isrc?: string;
}

export interface DuplicateGroup<T extends DeduplicatableTrack> {
  key: string;
  reason: "catalog_id" | "isrc" | "normalized_metadata";
  keep: T;
  duplicates: T[];
}

export interface DeduplicationReport<T extends DeduplicatableTrack> {
  totalTracks: number;
  uniqueCount: number;
  duplicateCount: number;
  duplicateGroups: Array<DuplicateGroup<T>>;
  duplicateTrackIds: string[];
}

const DURATION_BUCKET_MS = 8000;

export function analyzeDuplicates<T extends DeduplicatableTrack>(
  tracks: T[],
): DeduplicationReport<T> {
  const byCatalogId = new Map<string, T>();
  const byIsrc = new Map<string, T>();
  const byMetaKey = new Map<string, T[]>();

  const groups = new Map<string, DuplicateGroup<T>>();
  const duplicateIds: string[] = [];

  for (const track of tracks) {
    // 1. Check catalogId duplicate
    const catalogId = track.catalogId?.trim();
    if (catalogId) {
      const existing = byCatalogId.get(catalogId);
      if (existing) {
        recordDuplicate(groups, `catalog:${catalogId}`, "catalog_id", existing, track);
        duplicateIds.push(track.id);
        continue;
      }
      byCatalogId.set(catalogId, track);
    }

    // 2. Check ISRC duplicate
    const isrc = track.isrc?.trim().toUpperCase();
    if (isrc) {
      const existing = byIsrc.get(isrc);
      if (existing) {
        recordDuplicate(groups, `isrc:${isrc}`, "isrc", existing, track);
        duplicateIds.push(track.id);
        continue;
      }
      byIsrc.set(isrc, track);
    }

    // 3. Check normalized (title + primary artist + versionTags + duration within tolerance)
    const cleanedTitle = cleanTrackTitle(track.name);
    const cleanedArtist = cleanArtistName(track.artistName, cleanedTitle.featuredArtists);
    const versionKey = cleanedTitle.versionTags.slice().sort().join(",");
    const metaKey = `${cleanedTitle.normalized}||${normalizeText(cleanedArtist.primary)}||${versionKey}`;

    const candidates = byMetaKey.get(metaKey) ?? [];
    const matched = candidates.find((prev) => {
      if (!prev.durationInMillis || !track.durationInMillis) return true;
      return Math.abs(prev.durationInMillis - track.durationInMillis) <= DURATION_BUCKET_MS;
    });

    if (matched) {
      recordDuplicate(groups, `meta:${metaKey}`, "normalized_metadata", matched, track);
      duplicateIds.push(track.id);
    } else {
      candidates.push(track);
      byMetaKey.set(metaKey, candidates);
    }
  }

  return {
    totalTracks: tracks.length,
    uniqueCount: tracks.length - duplicateIds.length,
    duplicateCount: duplicateIds.length,
    duplicateGroups: Array.from(groups.values()),
    duplicateTrackIds: duplicateIds,
  };
}

function recordDuplicate<T extends DeduplicatableTrack>(
  groups: Map<string, DuplicateGroup<T>>,
  key: string,
  reason: DuplicateGroup<T>["reason"],
  keep: T,
  duplicate: T,
): void {
  const existing = groups.get(key);
  if (existing) {
    existing.duplicates.push(duplicate);
  } else {
    groups.set(key, {
      key,
      reason,
      keep,
      duplicates: [duplicate],
    });
  }
}
