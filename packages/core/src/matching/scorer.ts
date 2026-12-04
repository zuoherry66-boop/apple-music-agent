import type { CatalogSong } from "../client/types.js";
import { cleanArtistName, cleanTrackTitle, type VersionTag } from "./cleaner.js";

export interface SourceTrackInput {
  title: string;
  artist: string;
  album?: string;
  isrc?: string;
  durationMs?: number;
  sourceIndex?: number;
}

export type MatchCategory = "high_confidence" | "needs_confirmation" | "unmatched";

export interface MatchScoreResult {
  candidate: CatalogSong;
  score: number;
  matchMethod: "isrc" | "fuzzy";
  versionConflict: boolean;
  warnings: string[];
  reasons: string[];
}

export interface TrackMatchOutcome {
  source: SourceTrackInput;
  cleanedTitle: string;
  sourceVersionTags: VersionTag[];
  category: MatchCategory;
  bestMatch?: MatchScoreResult;
  alternatives: MatchScoreResult[];
  unmatchedReason?: "not_found" | "unavailable_in_storefront" | "low_confidence";
}

const SIGNIFICANT_VERSION_TAGS = new Set<VersionTag>([
  "live",
  "remix",
  "acoustic",
  "instrumental",
  "cover",
  "karaoke",
  "sped_up",
  "dj",
  "demo",
  "piano",
  "orchestral",
]);

function bigrams(str: string): string[] {
  const compact = str.replace(/\s+/g, "");
  if (compact.length < 2) return compact ? [compact] : [];
  const result: string[] = [];
  for (let i = 0; i < compact.length - 1; i++) {
    result.push(compact.slice(i, i + 2));
  }
  return result;
}

export function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const biA = bigrams(a);
  const biB = bigrams(b);
  if (biA.length === 0 || biB.length === 0) return 0;

  const counts = new Map<string, number>();
  for (const gram of biA) {
    counts.set(gram, (counts.get(gram) ?? 0) + 1);
  }

  let intersection = 0;
  for (const gram of biB) {
    const count = counts.get(gram) ?? 0;
    if (count > 0) {
      intersection++;
      counts.set(gram, count - 1);
    }
  }

  return (2 * intersection) / (biA.length + biB.length);
}

function tokenJaccard(a: string, b: string): number {
  const tokensA = new Set(a.split(" ").filter(Boolean));
  const tokensB = new Set(b.split(" ").filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let overlap = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) overlap++;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union === 0 ? 0 : overlap / union;
}

export function stringSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const dice = diceSimilarity(a, b);
  const jaccard = tokenJaccard(a, b);

  // Containment boost when one string cleanly contains the other (e.g., bilingual titles).
  let containment = 0;
  if (a.includes(b) || b.includes(a)) {
    const shorter = Math.min(a.length, b.length);
    const longer = Math.max(a.length, b.length);
    if (shorter >= 2) {
      containment = 0.65 + 0.3 * (shorter / longer);
    }
  }

  return Math.max(dice * 0.65 + jaccard * 0.35, dice, containment);
}

function computeArtistSimilarity(sourceArtists: string[], candidateArtists: string[]): number {
  if (sourceArtists.length === 0 || candidateArtists.length === 0) return 0;

  let bestPrimary = 0;
  for (const sa of sourceArtists) {
    for (const ca of candidateArtists) {
      const sim = stringSimilarity(sa, ca);
      if (sim > bestPrimary) bestPrimary = sim;
    }
  }

  // Average best match across source artists to reward multi-artist overlap.
  let total = 0;
  for (const sa of sourceArtists) {
    let bestForSa = 0;
    for (const ca of candidateArtists) {
      bestForSa = Math.max(bestForSa, stringSimilarity(sa, ca));
    }
    total += bestForSa;
  }
  const avg = total / sourceArtists.length;

  return Math.min(1, bestPrimary * 0.7 + avg * 0.3);
}

export function scoreCandidate(source: SourceTrackInput, candidate: CatalogSong): MatchScoreResult {
  const warnings: string[] = [];
  const reasons: string[] = [];

  if (!candidate.playable) {
    warnings.push("Track is not playable in the current storefront (missing playParams).");
  }

  // 1. Exact ISRC match takes top priority.
  const sourceIsrc = source.isrc?.trim().toUpperCase();
  const candIsrc = candidate.isrc?.trim().toUpperCase();
  if (sourceIsrc && candIsrc && sourceIsrc === candIsrc) {
    reasons.push(`Exact ISRC match (${sourceIsrc})`);
    return {
      candidate,
      score: candidate.playable ? 1.0 : 0.4,
      matchMethod: "isrc",
      versionConflict: false,
      warnings,
      reasons,
    };
  }

  const cleanedSourceTitle = cleanTrackTitle(source.title);
  const cleanedCandTitle = cleanTrackTitle(candidate.name);

  const cleanedSourceArtist = cleanArtistName(source.artist, cleanedSourceTitle.featuredArtists);
  const cleanedCandArtist = cleanArtistName(candidate.artistName, cleanedCandTitle.featuredArtists);

  const titleSim = stringSimilarity(cleanedSourceTitle.normalized, cleanedCandTitle.normalized);
  const artistSim = computeArtistSimilarity(
    cleanedSourceArtist.normalizedAll,
    cleanedCandArtist.normalizedAll,
  );

  let score = titleSim * 0.58 + artistSim * 0.42;
  reasons.push(`title=${titleSim.toFixed(2)}, artist=${artistSim.toFixed(2)}`);

  // 2. Version tag comparison (distinguish Original vs Live / Remix / Cover / Instrumental).
  const sourceSignificant = cleanedSourceTitle.versionTags.filter((t) =>
    SIGNIFICANT_VERSION_TAGS.has(t),
  );
  const candSignificant = cleanedCandTitle.versionTags.filter((t) =>
    SIGNIFICANT_VERSION_TAGS.has(t),
  );

  let versionConflict = false;
  if (sourceSignificant.length === 0 && candSignificant.length > 0) {
    versionConflict = true;
    const penalty =
      candSignificant.includes("cover") ||
      candSignificant.includes("karaoke") ||
      candSignificant.includes("instrumental")
        ? 0.35
        : 0.25;
    score -= penalty;
    warnings.push(
      `Version mismatch: source appears to be original, candidate is tagged [${candSignificant.join(", ")}]`,
    );
  } else if (sourceSignificant.length > 0) {
    const shared = sourceSignificant.filter((t) => candSignificant.includes(t));
    if (shared.length > 0) {
      score += 0.05;
      reasons.push(`version matched [${shared.join(", ")}]`);
    } else {
      versionConflict = true;
      score -= 0.22;
      warnings.push(
        `Version mismatch: source requests [${sourceSignificant.join(", ")}], candidate has [${candSignificant.join(", ") || "original"}]`,
      );
    }
  }

  // 3. Duration sanity check when source duration is provided.
  if (source.durationMs && candidate.durationInMillis) {
    const diffSec = Math.abs(source.durationMs - candidate.durationInMillis) / 1000;
    if (diffSec <= 5) {
      score += 0.04;
      reasons.push(`duration close (diff ${diffSec.toFixed(1)}s)`);
    } else if (diffSec > 25) {
      score -= 0.12;
      warnings.push(`Duration differs significantly (${diffSec.toFixed(0)}s)`);
    }
  }

  // 4. Optional album hint boost.
  if (source.album && candidate.albumName) {
    const albumSim = stringSimilarity(
      cleanTrackTitle(source.album).normalized,
      cleanTrackTitle(candidate.albumName).normalized,
    );
    if (albumSim >= 0.8) {
      score += 0.03;
      reasons.push("album matched");
    }
  }

  if (!candidate.playable) {
    score = Math.min(score, 0.45);
  }

  const clamped = Math.max(0, Math.min(1, Number(score.toFixed(4))));

  return {
    candidate,
    score: clamped,
    matchMethod: "fuzzy",
    versionConflict,
    warnings,
    reasons,
  };
}

export const HIGH_CONFIDENCE_THRESHOLD = 0.85;
export const NEEDS_CONFIRMATION_THRESHOLD = 0.55;

export function selectBestMatch(
  source: SourceTrackInput,
  candidates: CatalogSong[],
): TrackMatchOutcome {
  const cleanedSource = cleanTrackTitle(source.title);

  if (candidates.length === 0) {
    return {
      source,
      cleanedTitle: cleanedSource.cleaned,
      sourceVersionTags: cleanedSource.versionTags,
      category: "unmatched",
      alternatives: [],
      unmatchedReason: "not_found",
    };
  }

  const scored = candidates
    .map((candidate) => scoreCandidate(source, candidate))
    .sort((a, b) => b.score - a.score);

  const best = scored[0]!;
  const alternatives = scored.slice(1, 4);

  if (!best.candidate.playable) {
    return {
      source,
      cleanedTitle: cleanedSource.cleaned,
      sourceVersionTags: cleanedSource.versionTags,
      category: "unmatched",
      bestMatch: best,
      alternatives,
      unmatchedReason: "unavailable_in_storefront",
    };
  }

  if (best.score >= HIGH_CONFIDENCE_THRESHOLD && !best.versionConflict) {
    return {
      source,
      cleanedTitle: cleanedSource.cleaned,
      sourceVersionTags: cleanedSource.versionTags,
      category: "high_confidence",
      bestMatch: best,
      alternatives,
    };
  }

  if (best.score >= NEEDS_CONFIRMATION_THRESHOLD) {
    return {
      source,
      cleanedTitle: cleanedSource.cleaned,
      sourceVersionTags: cleanedSource.versionTags,
      category: "needs_confirmation",
      bestMatch: best,
      alternatives,
    };
  }

  return {
    source,
    cleanedTitle: cleanedSource.cleaned,
    sourceVersionTags: cleanedSource.versionTags,
    category: "unmatched",
    bestMatch: best,
    alternatives,
    unmatchedReason: "low_confidence",
  };
}
