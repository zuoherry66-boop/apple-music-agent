export type VersionTag =
  | "live"
  | "remix"
  | "acoustic"
  | "instrumental"
  | "cover"
  | "karaoke"
  | "sped_up"
  | "dj"
  | "demo"
  | "radio_edit"
  | "piano"
  | "orchestral";

export interface CleanedTitleResult {
  original: string;
  cleaned: string;
  normalized: string;
  versionTags: VersionTag[];
  featuredArtists: string[];
  strippedNoise: string[];
}

export interface CleanedArtistResult {
  original: string;
  primary: string;
  all: string[];
  normalizedAll: string[];
}

const VERSION_PATTERNS: Array<{ tag: VersionTag; regex: RegExp }> = [
  { tag: "live", regex: /\b(live|unplugged|in\s+concert|mtv\s+unplugged|at\s+[\w\s]+live)\b|现场版?|演唱会版?/i },
  { tag: "remix", regex: /\b(remix|rework|bootleg|club\s+mix|extended\s+mix|mashup|vip\s+mix)\b|混音版?/i },
  { tag: "acoustic", regex: /\b(acoustic|stripped)\b|木吉他版?|不插电/i },
  { tag: "instrumental", regex: /\b(instrumental|minus\s+one|backing\s+track|off\s+vocal)\b|伴奏|纯音乐版?/i },
  { tag: "cover", regex: /\b(cover|tribute|originally\s+performed\s+by)\b|翻唱/i },
  { tag: "karaoke", regex: /\b(karaoke)\b|卡拉OK|消音/i },
  { tag: "sped_up", regex: /\b(sped\s*up|speed\s*up|nightcore|slowed(?:\s*\+?\s*reverb)?)\b|变速版?|加快版?|降调版?/i },
  { tag: "dj", regex: /\b(dj\s*版?|dj\s+mix|dj\s+remix)\b|DJ版?/i },
  { tag: "demo", regex: /\b(demo)\b|小样/i },
  { tag: "radio_edit", regex: /\b(radio\s+edit|single\s+version|album\s+version)\b/i },
  { tag: "piano", regex: /\b(piano\s+ver(?:sion)?)\b|钢琴版/i },
  { tag: "orchestral", regex: /\b(orchestral|symphony|symphonic)\b|交响版|管弦乐版/i },
];

const NOISE_PATTERNS: RegExp[] = [
  /\b(official\s+(?:music\s+)?video|official\s+audio|official\s+mv|lyric\s+video|music\s+video|audio\s+only|visualizer)\b/i,
  /\b(\d{4}\s+remaster(?:ed)?|remaster(?:ed)?(?:\s+\d{4})?|deluxe(?:\s+edition)?|bonus\s+track|explicit|clean\s+version|hi-?res|lossless|hd|4k|hq)\b/i,
  /(抖音热歌|抖音版|抖音完整版|完整版|高清版?|无损|网易云热评|QQ音乐|热播|全网热播|官方MV|官方版|原声带|原声大碟)/i,
  /((?:电影|电视剧|网剧|动画|动漫|游戏|综艺)[《「『].*?[》」』](?:主题曲|片尾曲|片头曲|插曲|推广曲|宣传曲|印象曲)?)/i,
  /((?:主题曲|片尾曲|片头曲|插曲|推广曲|宣传曲|OST))/i,
];

const FEAT_PATTERN = /^(?:feat\.?|ft\.?|featuring|with)\s+(.+)$/i;

const BRACKET_GROUP_REGEX = /\s*(?:\(([^()]*)\)|\[([^[\]]*)\]|【([^【】]*)】|（([^（）]*)）)/g;

const TRAILING_DASH_NOISE_REGEX =
  /\s+[-–—]\s+((?:\d{4}\s+)?remaster(?:ed)?|live(?:\s+.*)?|remix(?:\s+.*)?|acoustic|instrumental|radio\s+edit|single\s+version|album\s+version|official\s+.*|bonus\s+track|sped\s*up|slowed.*|dj\s*版?|伴奏|现场版?|翻唱|完整版)$/i;

export function normalizeText(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’`´]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectVersionTags(text: string): VersionTag[] {
  const found = new Set<VersionTag>();
  for (const { tag, regex } of VERSION_PATTERNS) {
    if (regex.test(text)) {
      found.add(tag);
    }
  }
  return Array.from(found);
}

function isMarketingNoise(segment: string): boolean {
  return NOISE_PATTERNS.some((pattern) => pattern.test(segment));
}

export function cleanTrackTitle(rawTitle: string): CleanedTitleResult {
  const original = rawTitle.trim();
  const versionTags = new Set<VersionTag>();
  const featuredArtists: string[] = [];
  const strippedNoise: string[] = [];

  let working = original.normalize("NFKC");

  // 1. Inspect bracketed segments: extract feat artists, version tags, and strip noise/version suffixes.
  working = working.replace(BRACKET_GROUP_REGEX, (fullMatch, g1, g2, g3, g4) => {
    const inner = String(g1 ?? g2 ?? g3 ?? g4 ?? "").trim();
    if (!inner) return "";

    const featMatch = inner.match(FEAT_PATTERN);
    if (featMatch && featMatch[1]) {
      featuredArtists.push(...splitArtists(featMatch[1]));
      strippedNoise.push(inner);
      return "";
    }

    const tags = detectVersionTags(inner);
    if (tags.length > 0) {
      tags.forEach((t) => versionTags.add(t));
      strippedNoise.push(inner);
      return "";
    }

    if (isMarketingNoise(inner)) {
      strippedNoise.push(inner);
      return "";
    }

    return fullMatch;
  });

  // 2. Inspect trailing dash qualifiers like "Song - 2023 Remaster" or "Song - Live at Budokan".
  let prevWorking = "";
  while (working !== prevWorking) {
    prevWorking = working;
    working = working.replace(TRAILING_DASH_NOISE_REGEX, (_match, suffix: string) => {
      const trimmedSuffix = suffix.trim();
      const tags = detectVersionTags(trimmedSuffix);
      tags.forEach((t) => versionTags.add(t));
      strippedNoise.push(trimmedSuffix);
      return "";
    });
  }

  // 3. Extract inline trailing "feat. Artist" without parentheses.
  const inlineFeatRegex = /\s+(?:feat\.?|ft\.?|featuring)\s+(.+)$/i;
  const inlineFeatMatch = working.match(inlineFeatRegex);
  if (inlineFeatMatch && inlineFeatMatch[1]) {
    featuredArtists.push(...splitArtists(inlineFeatMatch[1]));
    strippedNoise.push(inlineFeatMatch[0].trim());
    working = working.replace(inlineFeatRegex, "");
  }

  // 4. Detect standalone version hints directly in remaining title (e.g. "DJ版" or "Remix" without brackets)
  for (const tag of detectVersionTags(working)) {
    versionTags.add(tag);
  }

  const cleaned = working.replace(/\s+/g, " ").trim();

  return {
    original,
    cleaned,
    normalized: normalizeText(cleaned),
    versionTags: Array.from(versionTags),
    featuredArtists: Array.from(new Set(featuredArtists)),
    strippedNoise,
  };
}

export function splitArtists(rawArtist: string): string[] {
  const normalized = rawArtist.normalize("NFKC").trim();
  if (!normalized) return [];

  return normalized
    .split(/\s*(?:,|;|\/|、|&|\+|×|\bx\b|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\band\b)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function cleanArtistName(rawArtist: string, extraFeatured: string[] = []): CleanedArtistResult {
  const original = rawArtist.trim();
  const baseArtists = splitArtists(original);
  const all = Array.from(new Set([...baseArtists, ...extraFeatured.map((a) => a.trim()).filter(Boolean)]));
  const primary = all[0] ?? original;

  return {
    original,
    primary,
    all,
    normalizedAll: Array.from(new Set(all.map(normalizeText).filter(Boolean))),
  };
}
