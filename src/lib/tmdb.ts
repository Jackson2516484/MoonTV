/* TMDB 客户端：把豆瓣的中文作品匹配到 TMDB 条目，取对应语言的标题/简介。
 * Key 存在用户自己浏览器 localStorage（moontv_tmdb_api_key），和 Gemini Key 一个路子；
 * Cloudflare Pages 读不到保险库里的 key，所以不走服务端注入。
 * 没有 Key、没匹配上、没翻译、请求失败时一律静默回落到中文，不报错、不弹错。 */

import type { Language } from '@/lib/i18n';

export const TMDB_API_KEY_STORAGE = 'moontv_tmdb_api_key';
const TMDB_CACHE_STORAGE = 'moontv_tmdb_cache_v1';
const TMDB_BASE = 'https://api.themoviedb.org/3';

const POSITIVE_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 有翻译的结果缓存 90 天
const NEGATIVE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 没匹配上的缓存 7 天（避免反复搜）
const CACHE_MAX_ENTRIES = 500;
const MAX_CONCURRENT = 4;
const FETCH_TIMEOUT_MS = 10000;

// 界面语言 -> TMDB locale
export const TMDB_LOCALES: Record<Language, string> = {
  'zh-CN': 'zh-CN',
  'zh-TW': 'zh-TW',
  en: 'en-US',
  ja: 'ja-JP',
  ar: 'ar-SA',
  fr: 'fr-FR',
};

export interface TmdbTranslation {
  title: string | null;
  overview: string | null;
}

export interface TmdbWorkInput {
  title: string;
  year?: string;
  /** 'movie' | 'tv' | ''（未知时用 /search/multi 同时搜两种） */
  type?: string;
}

export function getTmdbApiKey(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(TMDB_API_KEY_STORAGE);
    const key = raw ? raw.trim() : '';
    return key || null;
  } catch (_) {
    return null;
  }
}

export function saveTmdbApiKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    const v = key.trim();
    if (v) localStorage.setItem(TMDB_API_KEY_STORAGE, v);
    else localStorage.removeItem(TMDB_API_KEY_STORAGE);
  } catch (_) {
    // ignore
  }
}

export function clearTmdbApiKey(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(TMDB_API_KEY_STORAGE);
  } catch (_) {
    // ignore
  }
}

// ---------- 并发控制：最多 4 个 TMDB 请求同时跑，避免撞上 40/10s 限流 ----------
let running = 0;
const waiters: Array<() => void> = [];

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => waiters.push(resolve));
  }
  running++;
  try {
    return await fn();
  } finally {
    running--;
    const next = waiters.shift();
    if (next) next();
  }
}

async function tmdbFetch(
  path: string,
  params: Record<string, string>,
  apiKey: string,
): Promise<any | null> {
  try {
    const url = new URL(`${TMDB_BASE}${path}`);
    url.searchParams.set('api_key', apiKey);
    Object.entries(params).forEach(([k, v]) => {
      if (v) url.searchParams.set(k, v);
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await withSlot(() =>
        fetch(url.toString(), { signal: controller.signal }),
      );
      if (!res.ok) return null;
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  } catch (_) {
    return null;
  }
}

// ---------- 标题归一化 ----------
const TYPE_SUFFIXES = [
  '电影',
  '电视剧',
  '剧集',
  '综艺',
  '动漫',
  '纪录片',
  '短剧',
];

export function normalizeTitle(raw: string): string {
  let t = (raw || '').trim();
  // 搜索页会把 type_name 拼在标题后面（"xxx 电影"），先去掉
  for (const suf of TYPE_SUFFIXES) {
    if (t.endsWith(` ${suf}`)) {
      t = t.slice(0, t.length - suf.length - 1).trim();
      break;
    }
  }
  return t;
}

function compareKey(raw: string): string {
  // 去掉空白和标点（显式列出 ASCII + CJK 常见标点；不用 \p{P}，tsconfig 目标是 ES5）
  return normalizeTitle(raw)
    .toLowerCase()
    .replace(/[\s\-_.,;:!?'"'"'"()[\]{}<>《》「」『』、，。；：！？·…—/\\|@#$%^&*+=~`]/g, '');
}

// ---------- 缓存（localStorage，带 TTL 和条数上限） ----------
interface CacheEntry {
  tmdbId: number | null;
  mediaType: 'movie' | 'tv' | null;
  title: string | null;
  overview: string | null;
  ts: number;
}

type CacheStore = Record<string, CacheEntry>;

function loadCache(): CacheStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TMDB_CACHE_STORAGE);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function saveCache(store: CacheStore): void {
  if (typeof window === 'undefined') return;
  try {
    // 超过上限时按时间戳淘汰最旧的
    const entries = Object.entries(store);
    if (entries.length > CACHE_MAX_ENTRIES) {
      entries.sort((a, b) => a[1].ts - b[1].ts);
      const trimmed = entries.slice(entries.length - CACHE_MAX_ENTRIES);
      store = Object.fromEntries(trimmed);
    }
    localStorage.setItem(TMDB_CACHE_STORAGE, JSON.stringify(store));
  } catch (_) {
    // localStorage 满了或不可用时静默放弃缓存
  }
}

function cacheKeyForId(
  mediaType: string,
  title: string,
  year: string,
): string {
  return `id:${mediaType || 'any'}:${compareKey(title)}:${year || ''}`;
}

function cacheKeyForDetail(
  tmdbId: number,
  mediaType: string,
  locale: string,
): string {
  return `detail:${tmdbId}:${mediaType}:${locale}`;
}

// ---------- 匹配：按中文标题 + 年份 + 类型搜，宁可不匹配也不要错配 ----------
interface SearchCandidate {
  id: number;
  mediaType: 'movie' | 'tv';
  title: string;
  originalTitle: string;
  year: number | null;
}

async function searchTmdb(
  title: string,
  year: string,
  mediaType: '' | 'movie' | 'tv',
  apiKey: string,
): Promise<{ tmdbId: number; mediaType: 'movie' | 'tv' } | null> {
  const query = normalizeTitle(title);
  if (!query) return null;
  const yearNum = year ? parseInt(year, 10) : NaN;
  const wantYear = !Number.isNaN(yearNum);

  let results: any[] = [];
  if (mediaType === 'movie' || mediaType === 'tv') {
    const data = await tmdbFetch(`/search/${mediaType}`, {
      query,
      language: 'zh-CN',
      page: '1',
    }, apiKey);
    results = (data?.results || []).map((r: any) => ({
      ...r,
      media_type: mediaType,
    }));
  } else {
    // 类型未知：/search/multi 一次搜两种
    const data = await tmdbFetch('/search/multi', {
      query,
      language: 'zh-CN',
      page: '1',
    }, apiKey);
    results = (data?.results || []).filter(
      (r: any) => r.media_type === 'movie' || r.media_type === 'tv',
    );
  }

  const queryKey = compareKey(query);
  let best: SearchCandidate | null = null;
  let bestScore = 0;

  for (const r of results.slice(0, 5)) {
    const candTitle: string = r.title || r.name || '';
    const candOrig: string = r.original_title || r.original_name || '';
    const dateStr: string = r.release_date || r.first_air_date || '';
    const candYear = dateStr ? parseInt(dateStr.slice(0, 4), 10) : NaN;
    const hasYear = !Number.isNaN(candYear);

    // 年份必须对上（有年份可比时，允许 ±1 年的误差）
    if (wantYear && hasYear && Math.abs(candYear - yearNum) > 1) continue;
    // 标题必须沾边：原名/译名其一与查询完全一致，或互相包含
    const titleKey = compareKey(candTitle);
    const origKey = compareKey(candOrig);
    const exact = titleKey === queryKey || origKey === queryKey;
    const partial =
      (titleKey && (titleKey.includes(queryKey) || queryKey.includes(titleKey))) ||
      (origKey && (origKey.includes(queryKey) || queryKey.includes(origKey)));
    if (!exact && !partial) continue;

    let score = exact ? 100 : 70;
    if (wantYear && hasYear) {
      score += candYear === yearNum ? 10 : 5;
    } else if (!wantYear) {
      // 没给年份时只认标题完全一致
      if (!exact) continue;
    }
    if (score > bestScore) {
      bestScore = score;
      best = {
        id: r.id,
        mediaType: r.media_type as 'movie' | 'tv',
        title: candTitle,
        originalTitle: candOrig,
        year: hasYear ? candYear : null,
      };
    }
  }

  // 阈值：标题完全一致才算；仅“沾边”又没年份佐证的不认
  if (!best || bestScore < 100) return null;
  return { tmdbId: best.id, mediaType: best.mediaType };
}

async function getTmdbDetails(
  tmdbId: number,
  mediaType: 'movie' | 'tv',
  locale: string,
  apiKey: string,
  originalTitle: string,
): Promise<TmdbTranslation | null> {
  const data = await tmdbFetch(`/${mediaType}/${tmdbId}`, {
    language: locale,
  }, apiKey);
  if (!data) return null;
  const title: string = data.title || data.name || '';
  const overview: string = data.overview || '';
  // TMDB 没该语言的标题时会返回原文；和中文原标题一样就等于没翻译
  const translatedTitle =
    title && compareKey(title) !== compareKey(originalTitle) ? title : null;
  const translatedOverview = overview ? overview : null;
  if (!translatedTitle && !translatedOverview) return null;
  return { title: translatedTitle, overview: translatedOverview };
}

// ---------- 对外入口：翻译一部作品，失败/无 Key/中文语言时返回 null ----------
const inflight = new Map<string, Promise<TmdbTranslation | null>>();

export async function translateWork(
  input: TmdbWorkInput,
  language: Language,
): Promise<TmdbTranslation | null> {
  // 中文语言不用翻译；没有 Key 不调接口
  if (language === 'zh-CN' || language === 'zh-TW') return null;
  const apiKey = getTmdbApiKey();
  if (!apiKey) return null;
  const title = normalizeTitle(input.title);
  if (!title) return null;

  const locale = TMDB_LOCALES[language];
  const year = (input.year || '').trim();
  const mediaType = input.type === 'movie' || input.type === 'tv' ? input.type : '';

  const idKey = cacheKeyForId(mediaType, title, year);
  const store = loadCache();
  const now = Date.now();

  // 1) 先看详情缓存（按 TMDB id + 语言）
  const cachedId = store[idKey];
  if (cachedId && cachedId.tmdbId && cachedId.mediaType) {
    const dKey = cacheKeyForDetail(cachedId.tmdbId, cachedId.mediaType, locale);
    const cachedDetail = store[dKey];
    if (cachedDetail && now - cachedDetail.ts < POSITIVE_TTL_MS) {
      return { title: cachedDetail.title, overview: cachedDetail.overview };
    }
  }
  // 负缓存：之前搜过没匹配上，7 天内不再搜
  if (cachedId && cachedId.tmdbId === null && now - cachedId.ts < NEGATIVE_TTL_MS) {
    return null;
  }

  // 2) 同一个标题+语言正在请求时直接复用，不重复发
  const inflightKey = `${idKey}|${locale}`;
  const existing = inflight.get(inflightKey);
  if (existing) return existing;

  const job = (async (): Promise<TmdbTranslation | null> => {
    const fresh = loadCache();
    // 2a) 匹配 TMDB id（有缓存就用缓存的 id，不再搜）
    let match = fresh[idKey];
    let tmdbId: number | null = null;
    let matchedType: 'movie' | 'tv' | null = null;
    if (match && match.tmdbId && match.mediaType && now - match.ts < POSITIVE_TTL_MS) {
      tmdbId = match.tmdbId;
      matchedType = match.mediaType;
    } else {
      const found = await searchTmdb(title, year, mediaType, apiKey);
      if (!found) {
        fresh[idKey] = {
          tmdbId: null,
          mediaType: null,
          title: null,
          overview: null,
          ts: now,
        };
        saveCache(fresh);
        return null;
      }
      tmdbId = found.tmdbId;
      matchedType = found.mediaType;
      fresh[idKey] = {
        tmdbId,
        mediaType: matchedType,
        title: null,
        overview: null,
        ts: now,
      };
      saveCache(fresh);
    }

    // 2b) 取对应语言的详情
    const dKey = cacheKeyForDetail(tmdbId, matchedType, locale);
    const cachedDetail = fresh[dKey];
    if (cachedDetail && now - cachedDetail.ts < POSITIVE_TTL_MS) {
      return { title: cachedDetail.title, overview: cachedDetail.overview };
    }
    const detail = await getTmdbDetails(tmdbId, matchedType, locale, apiKey, title);
    if (!detail) {
      // 该语言没翻译：也缓存一下，避免每次打开都重复请求
      fresh[dKey] = {
        tmdbId,
        mediaType: matchedType,
        title: null,
        overview: null,
        ts: now,
      };
      saveCache(fresh);
      return null;
    }
    fresh[dKey] = {
      tmdbId,
      mediaType: matchedType,
      title: detail.title,
      overview: detail.overview,
      ts: now,
    };
    saveCache(fresh);
    return detail;
  })();

  inflight.set(inflightKey, job);
  try {
    return await job;
  } finally {
    inflight.delete(inflightKey);
  }
}
