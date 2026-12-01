export interface SteamFreeGameLink {
  label: string;
  url: string;
  kind: 'steam' | 'claim' | 'announcement';
}

export interface SteamFreeGameItem {
  id: string;
  groupSlug: 'freegamesfinders' | 'freeegames';
  groupName: string;
  groupUrl: string;
  title: string;
  summary: string;
  pubDate: string;
  timestampMs: number;
  announcementUrl: string;
  steamStoreUrl: string | null;
  primaryUrl: string;
  links: SteamFreeGameLink[];
}

export interface SteamFreeGamesResponse {
  items: SteamFreeGameItem[];
  fetchedAt: string;
  groups: Array<{
    slug: 'freegamesfinders' | 'freeegames';
    name: string;
    url: string;
    ok: boolean;
  }>;
}

const STEAM_GROUPS: Array<{
  slug: 'freegamesfinders' | 'freeegames';
  name: string;
  url: string;
  rssUrl: string;
}> = [
  {
    slug: 'freegamesfinders',
    name: 'Free Games Finders',
    url: 'https://steamcommunity.com/groups/freegamesfinders',
    rssUrl: 'https://steamcommunity.com/groups/freegamesfinders/rss/',
  },
  {
    slug: 'freeegames',
    name: 'FREE GAMES! GIVEAWAYS!',
    url: 'https://steamcommunity.com/groups/freeegames',
    rssUrl: 'https://steamcommunity.com/groups/freeegames/rss/',
  },
];

const CACHE_TTL_MS = 3 * 60 * 1000;
let cachedResult: SteamFreeGamesResponse | null = null;
let cachedAtMs = 0;

function stripCdata(raw: string): string {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function unwrapSteamLink(rawHref: string): string | null {
  let cleaned = decodeHtmlEntities(rawHref).trim();
  if (!/^https?:\/\//i.test(cleaned)) return null;

  try {
    const parsed = new URL(cleaned);
    if (
      parsed.hostname.endsWith('steamcommunity.com') &&
      parsed.pathname.startsWith('/linkfilter')
    ) {
      const target =
        parsed.searchParams.get('u') || parsed.searchParams.get('url');
      if (target && /^https?:\/\//i.test(target)) {
        cleaned = target;
      }
    }
    const finalParsed = new URL(cleaned);
    // Filter out malformed mailto-like http://user@domain links
    if (finalParsed.username || finalParsed.href.includes('@')) {
      if (!finalParsed.pathname || finalParsed.pathname === '/') {
        return null;
      }
    }
    return finalParsed.toString();
  } catch {
    return null;
  }
}

function extractTagValue(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(regex);
  return match ? stripCdata(match[1]) : '';
}

function extractLinksFromHtml(
  decodedHtml: string,
  announcementUrl: string
): {
  links: SteamFreeGameLink[];
  steamStoreUrl: string | null;
  primaryUrl: string;
} {
  const links: SteamFreeGameLink[] = [];
  const seenUrls = new Set<string>();
  let steamStoreUrl: string | null = null;
  let firstClaimUrl: string | null = null;

  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = anchorRegex.exec(decodedHtml)) !== null) {
    const unwrapped = unwrapSteamLink(m[1]);
    if (!unwrapped || seenUrls.has(unwrapped)) continue;

    let hostname = '';
    try {
      hostname = new URL(unwrapped).hostname.toLowerCase();
    } catch {
      continue;
    }

    const rawText = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();

    const isSteamStore =
      hostname === 'store.steampowered.com' ||
      hostname.endsWith('.steampowered.com');

    if (isSteamStore && !steamStoreUrl) {
      steamStoreUrl = unwrapped;
    } else if (!isSteamStore && !firstClaimUrl) {
      firstClaimUrl = unwrapped;
    }

    seenUrls.add(unwrapped);

    let label = rawText;
    if (!label || /^https?:\/\//i.test(label) || /^link$/i.test(label)) {
      label = isSteamStore
        ? 'Steam Store'
        : hostname.replace(/^www\./, '');
    } else if (isSteamStore && /steam\s*store/i.test(label)) {
      label = 'Steam Store';
    }

    links.push({
      label: label.slice(0, 40),
      url: unwrapped,
      kind: isSteamStore ? 'steam' : 'claim',
    });
  }

  if (announcementUrl && !seenUrls.has(announcementUrl)) {
    links.push({
      label: 'Оголошення Steam',
      url: announcementUrl,
      kind: 'announcement',
    });
  }

  const primaryUrl = steamStoreUrl || firstClaimUrl || announcementUrl;
  return {
    links: links.slice(0, 4),
    steamStoreUrl,
    primaryUrl,
  };
}

function buildSummaryText(decodedHtml: string): string {
  const plain = decodedHtml
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[[^\]]+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= 165) return plain;
  return `${plain.slice(0, 162).trimEnd()}...`;
}

function parseGroupRss(
  xml: string,
  group: (typeof STEAM_GROUPS)[number]
): SteamFreeGameItem[] {
  const items: SteamFreeGameItem[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null && items.length < 8) {
    const block = match[1];
    const title = decodeHtmlEntities(extractTagValue(block, 'title')).trim();
    const rawDesc = extractTagValue(block, 'description');
    const decodedDesc = decodeHtmlEntities(rawDesc);
    const announcementUrl =
      decodeHtmlEntities(extractTagValue(block, 'link')) ||
      decodeHtmlEntities(extractTagValue(block, 'guid')) ||
      group.url;
    const guid =
      decodeHtmlEntities(extractTagValue(block, 'guid')) || announcementUrl;
    const pubDateRaw = extractTagValue(block, 'pubDate');
    const parsedTime = Date.parse(pubDateRaw);
    const timestampMs = Number.isNaN(parsedTime) ? 0 : parsedTime;

    if (!title) continue;

    const { links, steamStoreUrl, primaryUrl } = extractLinksFromHtml(
      decodedDesc,
      announcementUrl
    );

    items.push({
      id: `${group.slug}:${guid}`,
      groupSlug: group.slug,
      groupName: group.name,
      groupUrl: group.url,
      title,
      summary: buildSummaryText(decodedDesc),
      pubDate: timestampMs ? new Date(timestampMs).toISOString() : '',
      timestampMs,
      announcementUrl,
      steamStoreUrl,
      primaryUrl,
      links,
    });
  }

  return items;
}

export async function fetchSteamFreeGames(
  force = false
): Promise<SteamFreeGamesResponse> {
  const now = Date.now();
  if (!force && cachedResult && now - cachedAtMs < CACHE_TTL_MS) {
    return cachedResult;
  }

  const groupResults = await Promise.all(
    STEAM_GROUPS.map(async (group) => {
      try {
        const resp = await fetch(group.rssUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            Accept: 'application/rss+xml, application/xml, text/xml',
          },
          signal: AbortSignal.timeout(10000),
        });
        if (!resp.ok) {
          return { group, ok: false, items: [] as SteamFreeGameItem[] };
        }
        const xml = await resp.text();
        return { group, ok: true, items: parseGroupRss(xml, group) };
      } catch {
        return { group, ok: false, items: [] as SteamFreeGameItem[] };
      }
    })
  );

  const allItems = groupResults
    .flatMap((r) => r.items)
    .sort((a, b) => b.timestampMs - a.timestampMs)
    .slice(0, 16);

  const result: SteamFreeGamesResponse = {
    items: allItems,
    fetchedAt: new Date().toISOString(),
    groups: groupResults.map((r) => ({
      slug: r.group.slug,
      name: r.group.name,
      url: r.group.url,
      ok: r.ok,
    })),
  };

  if (groupResults.some((r) => r.ok)) {
    cachedResult = result;
    cachedAtMs = now;
  }

  return result;
}
