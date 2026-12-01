import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  ExternalLink,
  Gift,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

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

export interface SteamGroupStatus {
  slug: 'freegamesfinders' | 'freeegames';
  name: string;
  url: string;
  ok: boolean;
}

interface SteamFreeGamesApiResponse {
  items?: SteamFreeGameItem[];
  fetchedAt?: string;
  groups?: SteamGroupStatus[];
  error?: string;
}

export interface SteamFreeGamesFeedState {
  items: SteamFreeGameItem[];
  groups: SteamGroupStatus[];
  fetchedAt: string | null;
  isLoading: boolean;
  errorMsg: string | null;
  unreadCount: number;
  isUnread: (id: string) => boolean;
  markSeen: (id: string) => void;
  markAllSeen: () => void;
  refresh: (force?: boolean) => Promise<void>;
}

const SEEN_STORAGE_KEY = 'timecore_steam_free_seen_v1';
const POLL_INTERVAL_MS = 5 * 60 * 1000;

const DATE_FORMATTER = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function readSeenIds(): string[] {
  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

function writeSeenIds(ids: string[]) {
  try {
    window.localStorage.setItem(
      SEEN_STORAGE_KEY,
      JSON.stringify(ids.slice(-120))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function useSteamFreeGames(): SteamFreeGamesFeedState {
  const [items, setItems] = useState<SteamFreeGameItem[]>([]);
  const [groups, setGroups] = useState<SteamGroupStatus[]>([
    {
      slug: 'freegamesfinders',
      name: 'Free Games Finders',
      url: 'https://steamcommunity.com/groups/freegamesfinders',
      ok: true,
    },
    {
      slug: 'freeegames',
      name: 'FREE GAMES! GIVEAWAYS!',
      url: 'https://steamcommunity.com/groups/freeegames',
      ok: true,
    },
  ]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [seenIds, setSeenIds] = useState<string[]>(() => readSeenIds());

  const refresh = useCallback(async (force = false) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const endpoint = force
        ? '/api/steam/free-games?force=1'
        : '/api/steam/free-games';
      const resp = await fetch(endpoint, { cache: 'no-store' });
      const data = (await resp.json()) as SteamFreeGamesApiResponse;
      if (!resp.ok) {
        throw new Error(
          data.error || 'Не вдалося завантажити сповіщення спільнот Steam.'
        );
      }
      if (Array.isArray(data.items)) {
        setItems(data.items);
      }
      if (Array.isArray(data.groups) && data.groups.length > 0) {
        setGroups(data.groups);
      }
      if (data.fetchedAt) {
        setFetchedAt(data.fetchedAt);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Не вдалося отримати дані зі спільнот Steam.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh(false);
    const id = window.setInterval(() => {
      void refresh(false);
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  const seenSet = useMemo(() => new Set(seenIds), [seenIds]);

  const unreadCount = useMemo(
    () => items.reduce((acc, item) => (seenSet.has(item.id) ? acc : acc + 1), 0),
    [items, seenSet]
  );

  const isUnread = useCallback(
    (id: string) => !seenSet.has(id),
    [seenSet]
  );

  const markSeen = useCallback((id: string) => {
    setSeenIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id].slice(-120);
      writeSeenIds(next);
      return next;
    });
  }, []);

  const markAllSeen = useCallback(() => {
    setSeenIds((prev) => {
      const merged = new Set(prev);
      for (const item of items) {
        merged.add(item.id);
      }
      const next = Array.from(merged).slice(-120);
      writeSeenIds(next);
      return next;
    });
  }, [items]);

  return {
    items,
    groups,
    fetchedAt,
    isLoading,
    errorMsg,
    unreadCount,
    isUnread,
    markSeen,
    markAllSeen,
    refresh,
  };
}

interface SteamFreeGamesBarProps {
  isOpen: boolean;
  feed: SteamFreeGamesFeedState;
  onClose: () => void;
}

export function SteamFreeGamesBar({
  isOpen,
  feed,
  onClose,
}: SteamFreeGamesBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const [groupFilter, setGroupFilter] = useState<
    'all' | 'freegamesfinders' | 'freeegames'
  >('all');

  const filteredItems = useMemo(() => {
    if (groupFilter === 'all') return feed.items;
    return feed.items.filter((item) => item.groupSlug === groupFilter);
  }, [feed.items, groupFilter]);

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          key="steam-free-games-bar"
          initial={{
            opacity: 0,
            y: prefersReducedMotion ? 0 : -6,
          }}
          animate={{ opacity: 1, y: 0 }}
          exit={{
            opacity: 0,
            y: prefersReducedMotion ? 0 : -6,
          }}
          transition={{
            duration: prefersReducedMotion ? 0.01 : 0.18,
            ease: [0.16, 1, 0.3, 1],
          }}
          role="region"
          aria-label="Сповіщення про безкоштовні ігри в Steam"
          className="mt-4 rounded steam-well border border-[#2a475e] p-4 space-y-3"
        >
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Gift
                className={`w-4 h-4 shrink-0 ${
                  feed.unreadCount > 0 ? 'text-[#8ed629]' : 'text-[#66c0f4]'
                }`}
              />
              <span className="font-display text-sm font-semibold text-white truncate">
                Роздачі ігор у Steam
              </span>
              {feed.unreadCount > 0 && (
                <span className="text-xs font-mono tabular-nums text-[#8ed629] whitespace-nowrap">
                  · {feed.unreadCount} нових
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {feed.unreadCount > 0 && (
                <button
                  type="button"
                  onClick={feed.markAllSeen}
                  title="Позначити всі сповіщення прочитаними"
                  className="min-h-[32px] px-2.5 py-1 rounded bg-[#162230] hover:bg-[#1f3145] border border-[#2a475e] text-[#8ed629] hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Прочитано</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void feed.refresh(true)}
                disabled={feed.isLoading}
                title="Оновити стрічку роздач"
                aria-label="Оновити роздачі"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded bg-[#162230] hover:bg-[#233a51] border border-[#2a475e] text-[#66c0f4] hover:text-white disabled:opacity-60 transition-colors cursor-pointer"
              >
                {feed.isLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Закрити сповіщення Steam"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded text-[#8f98a0] hover:text-white hover:bg-[#1e2c3d] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Group Filter Tabs */}
          <div
            role="tablist"
            aria-label="Фільтр спільнот Steam"
            className="flex flex-wrap items-center gap-1 rounded bg-[#0e141b] border border-[#233346] p-1"
          >
            {(
              [
                { id: 'all', label: 'Усі спільноти' },
                { id: 'freegamesfinders', label: 'Free Games Finders' },
                { id: 'freeegames', label: 'FREE GAMES! GIVEAWAYS!' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={groupFilter === tab.id}
                onClick={() => setGroupFilter(tab.id)}
                className={`min-h-[30px] px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  groupFilter === tab.id
                    ? 'bg-[#233a51] text-white'
                    : 'text-[#8f98a0] hover:text-[#c7d5e0]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Content Area */}
          {feed.isLoading && feed.items.length === 0 ? (
            <div className="flex items-center gap-2.5 rounded bg-[#0e141b] border border-[#233346] px-3.5 py-4 text-xs text-[#66c0f4]">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>Завантажуємо свіжі роздачі зі спільнот Steam...</span>
            </div>
          ) : feed.errorMsg && feed.items.length === 0 ? (
            <div className="rounded bg-[#0e141b] border border-[#cd412b]/50 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#f06b55]">{feed.errorMsg}</span>
              <button
                type="button"
                onClick={() => void feed.refresh(true)}
                className="min-h-[32px] px-3 py-1 rounded bg-[#233a51] hover:bg-[#2f4d6b] text-white font-medium cursor-pointer"
              >
                Спробувати ще
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded bg-[#0e141b] border border-[#233346] px-3.5 py-4 text-xs text-[#8f98a0] flex items-center gap-2">
              <Bell className="w-4 h-4 shrink-0 text-[#66c0f4]" />
              <span>Наразі немає оголошень для обраної спільноти.</span>
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto rounded bg-[#0e141b] border border-[#233346] divide-y divide-[#1d2b3b]">
              {filteredItems.map((item) => {
                const unread = feed.isUnread(item.id);
                const formattedDate = item.timestampMs
                  ? DATE_FORMATTER.format(new Date(item.timestampMs))
                  : '';
                return (
                  <div
                    key={item.id}
                    className={`px-3.5 py-3 space-y-2 transition-colors ${
                      unread ? 'bg-[#121e28]' : ''
                    }`}
                  >
                    {/* Clean unboxed typographic metadata */}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#8f98a0]">
                      <div className="flex items-center gap-1.5 min-w-0 truncate">
                        {unread && (
                          <span className="text-[#8ed629] font-semibold shrink-0">
                            Нове ·
                          </span>
                        )}
                        <span className="text-[#66c0f4] truncate">
                          {item.groupName}
                        </span>
                        {formattedDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums shrink-0">
                              {formattedDate}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Title linking directly to primary Steam / giveaway URL */}
                    <a
                      href={item.primaryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => feed.markSeen(item.id)}
                      className="block text-xs sm:text-sm font-semibold text-white hover:text-[#66c0f4] transition-colors leading-snug"
                    >
                      {item.title}
                    </a>

                    {item.summary && (
                      <p className="text-[11px] text-[#8f98a0] leading-relaxed line-clamp-2">
                        {item.summary}
                      </p>
                    )}

                    {/* Direct Action Links */}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {item.links.map((lnk) => (
                        <a
                          key={lnk.url}
                          href={lnk.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => feed.markSeen(item.id)}
                          className={`min-h-[30px] px-2.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                            lnk.kind === 'steam'
                              ? 'bg-[#2a475e] hover:bg-[#375c79] text-[#66c0f4] hover:text-white border border-[#66c0f4]/40'
                              : lnk.kind === 'claim'
                              ? 'bg-[#1e3318] hover:bg-[#2a4722] text-[#8ed629] hover:text-white border border-[#8ed629]/40'
                              : 'bg-[#16202b] hover:bg-[#202e3e] text-[#c7d5e0] hover:text-white border border-[#2a3f5a]'
                          }`}
                        >
                          <span>{lnk.label}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Direct Links to Both Monitored Steam Communities */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#8f98a0]">
            <div className="flex flex-wrap items-center gap-3">
              {feed.groups.map((grp) => (
                <a
                  key={grp.slug}
                  href={grp.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#66c0f4] hover:text-white transition-colors"
                >
                  <span>{grp.name}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>
            {feed.fetchedAt && (
              <span className="font-mono tabular-nums text-[11px] text-[#6d7884]">
                Оновлено о{' '}
                {new Intl.DateTimeFormat('uk-UA', {
                  hour: '2-digit',
                  minute: '2-digit',
                }).format(new Date(feed.fetchedAt))}
              </span>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
