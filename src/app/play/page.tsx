/* eslint-disable @typescript-eslint/ban-ts-comment, @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console, @next/next/no-img-element */

'use client';

import Artplayer from 'artplayer';
import Hls from 'hls.js';
import { Bot, Check, Heart, Loader2, Share2, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import {
  deleteFavorite,
  deletePlayRecord,
  deleteSkipConfig,
  generateStorageKey,
  getAllPlayRecords,
  getSkipConfig,
  isFavorited,
  saveFavorite,
  savePlayRecord,
  saveSkipConfig,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { SearchResult } from '@/lib/types';
import {
  getVideoResolutionFromM3u8,
  preflightM3u8Mode,
  processImageUrl,
} from '@/lib/utils';

import EpisodeSelector from '@/components/EpisodeSelector';
import AIChatPanel from '@/components/AIChatPanel';
import AIComments from '@/components/AIComments';
import PageLayout from '@/components/PageLayout';

import CastModal from '@/components/CastModal';
import SleepTimerModal from '@/components/SleepTimerModal';
import { useTmdbTranslation } from '@/components/useTmdbTranslation';
import { getLiveCastProxyUrl, toAbsoluteUrl } from '@/lib/dlna';
import {
  downloadDirect,
  downloadM3u8,
  isM3u8Url,
  shareSavedFile,
  type SavedFile,
} from '@/lib/download';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  ARTPLAYER_I18N,
  ARTPLAYER_LANG_MAP,
} from '@/lib/artplayer-i18n';

// 扩展 HTMLVideoElement 类型以支持 hls 属性
declare global {
  interface HTMLVideoElement {
    hls?: any;
  }
}

// 后台播放 / 定时关闭：控制栏图标（art-icon 风格 inline SVG）
const BG_PLAY_ICON_OFF =
  '<i class="art-icon flex"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 18v-6a9 9 0 0 1 18 0v6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></i>';
const BG_PLAY_ICON_ON =
  '<i class="art-icon flex"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 18v-6a9 9 0 0 1 18 0v6" stroke="#22c55e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" stroke="#22c55e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></i>';
const SLEEP_TIMER_ICON =
  '<i class="art-icon flex"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></i>';
// 画中画：控制栏图标（art-icon 风格 inline SVG），开启时描边变绿
const PIP_ICON_OFF =
  '<i class="art-icon flex"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="2"/><rect x="12" y="12" width="7" height="5" rx="1" fill="currentColor"/></svg></i>';
const PIP_ICON_ON =
  '<i class="art-icon flex"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="5" width="18" height="14" rx="2" stroke="#22c55e" stroke-width="2"/><rect x="12" y="12" width="7" height="5" rx="1" fill="#22c55e"/></svg></i>';

// 视频代理：视频源 CDN 会按地区屏蔽（实测对云端地区返回 403，
// 用户手机上也可能超时 / 被重置），浏览器直连不可靠。
// 默认优先直连 CDN（用户手机上直连是通的，代理出口反而被
// CDN 屏蔽）；直连不通时才走站内 /api/video-proxy 兜底，
// 由服务端代取，浏览器只和本站说话。
// NEXT_PUBLIC_VIDEO_PROXY 为空字符串时关闭代理（只直连）；
// 未设置时默认开启 /api/video-proxy 作为兜底。
const VIDEO_PROXY_BASE: string =
  process.env.NEXT_PUBLIC_VIDEO_PROXY ?? '/api/video-proxy';

// 把一个视频地址改写为经站内代理的地址；代理关闭、非 http(s)
// 地址、或已经是代理地址时原样返回。
function toVideoProxyUrl(url: string): string {
  if (!VIDEO_PROXY_BASE || !url) return url;
  if (!/^https?:\/\//i.test(url)) return url;
  try {
    const base =
      typeof window !== 'undefined'
        ? new URL(VIDEO_PROXY_BASE, window.location.href)
        : new URL(VIDEO_PROXY_BASE, 'http://localhost');
    const u =
      typeof window !== 'undefined'
        ? new URL(url, window.location.href)
        : new URL(url, 'http://localhost');
    // 已是代理地址：不再套一层
    if (u.origin === base.origin && u.pathname === base.pathname) {
      return url;
    }
  } catch {
    // 解析失败：按原样处理
  }
  return `${VIDEO_PROXY_BASE}?url=${encodeURIComponent(url)}`;
}

// 判断一个地址是否已经是站内视频代理地址
// （/api/video-proxy?url=...）。代理模式下 manifest 请求地址
// 本身就是代理地址，loader 需要据此还原直连地址来恢复
// response.url（供相对分片解析）。
function isVideoProxyUrl(url: string): boolean {
  if (!VIDEO_PROXY_BASE || !url) return false;
  try {
    const base =
      typeof window !== 'undefined'
        ? new URL(VIDEO_PROXY_BASE, window.location.href)
        : new URL(VIDEO_PROXY_BASE, 'http://localhost');
    const u =
      typeof window !== 'undefined'
        ? new URL(url, window.location.href)
        : new URL(url, 'http://localhost');
    return u.origin === base.origin && u.pathname === base.pathname;
  } catch {
    return false;
  }
}

function PlayPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, language } = useLanguage();

  // ----------------------------------------------------------------------------- 
  // 状态变量（State）
  // ----------------------------------------------------------------------------- 
  const [loading, setLoading] = useState(true);
  const [loadingStage, setLoadingStage] = useState<'searching' | 'preferring' | 'fetching' | 'ready'>('searching');
  const [loadingMessage, setLoadingMessage] = useState(
    t('playerSearchingSources')
  );
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<SearchResult | null>(null);

  // 收藏状态
  const [favorited, setFavorited] = useState(false);

  // AI问片
  const [showAIChat, setShowAIChat] = useState(false);
  // 下载状态
  const [downloading, setDownloading] = useState(false);
  const [downloadTip, setDownloadTip] = useState<string | null>(null);
  // 下载完成后的文件信息：App 内显示“已保存 + 分享/保存”卡片，
  // 而不是像以前那样悄悄消失，用户根本不知道下没下下来。
  const [downloadDone, setDownloadDone] = useState<SavedFile | null>(null);
  const [downloadShareMsg, setDownloadShareMsg] = useState<string | null>(
    null,
  );
  const [castOpen, setCastOpen] = useState(false);

  // 后台播放：控制栏开关，状态存 localStorage，刷新后保持。
  // 开启后页面隐藏（切后台/锁屏）时不暂停视频，音频继续播；
  // 本页本来就没有 visibilitychange 暂停逻辑，只有保存进度的监听，
  // 所以开启后什么都不用跳过，video 保持正常播放即可。
  const BACKGROUND_PLAY_KEY = 'moontv_background_play';
  const [backgroundPlay, setBackgroundPlay] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(BACKGROUND_PLAY_KEY) === 'true';
    }
    return false;
  });
  const backgroundPlayRef = useRef(backgroundPlay);
  // 定时关闭：结束时间戳（墙钟），存 localStorage，刷新后未到时间就恢复倒计时
  const SLEEP_TIMER_KEY = 'moontv_sleep_timer_end';
  const [sleepTimerEnd, setSleepTimerEnd] = useState<number | null>(() => {
    if (typeof window !== 'undefined') {
      const v = Number(localStorage.getItem(SLEEP_TIMER_KEY));
      if (v > Date.now()) return v;
      if (v) localStorage.removeItem(SLEEP_TIMER_KEY);
    }
    return null;
  });
  const [sleepRemainingMs, setSleepRemainingMs] = useState<number | null>(
    null,
  );
  const [sleepTimerOpen, setSleepTimerOpen] = useState(false);
  // 定时到时提示（toast 方式：error 是全屏错误页，不能用来做提示）
  const [sleepTimerTip, setSleepTimerTip] = useState<string | null>(null);
  const sleepRemainingMsRef = useRef<number | null>(null);
  // 定时已到：切集时新播的集也要立刻暂停（兜底，见 canplay 处理）
  const sleepTimerFiredRef = useRef(false);
  // 后台切集时自动播放被浏览器拦下过：回到前台时重试
  const autoPlayBlockedRef = useRef(false);
  // 后台播放兜底 play() 是否已对当前播放器/当前集尝试过。
  // video:canplay 在 HLS 缓冲波动时会反复触发，不能每次都调 play()，
  // 否则会在自动播放被拦下时对同一集重复发 play()（见 canplay 处理）。
  const bgAutoPlayTriedRef = useRef(false);
  // 已知死源计数：同一视频地址的 manifest 已快速失败的次数。
  // ArtPlayer 的 video:error 会重试 url（最多 5 次），每次重试都会
  // 重新触发 customType 新建 Hls；达到阈值后不再新建 Hls，
  // 改走原生 src 直接报错，避免对永久死源反复建 Hls。
  const manifestFailRef = useRef<{ url: string; count: number }>({
    url: '',
    count: 0,
  });
  // 同一 URL 累计创建 Hls 的次数兜底（页面级，按 URL 区分）：
  // ArtPlayer 的重连计数遇 canplay 就清零，销毁/重建循环实际
  // 无界；同一 URL 累计超过 6 次就不再创建，直接报错，不建
  // Hls、不 attachMedia，让无限循环变成可显示的报错页。
  // 换了新 URL 重新计。
  const hlsCreateCountRef = useRef<{ url: string; count: number }>({
    url: '',
    count: 0,
  });
  // 是否已成功加载过任一分片（当前集）：起播阶段分片就被封时
  // （fragLoadError / keyLoadError 等），直接走快速失败；
  // 一旦已加载过分片（播放曾经跑起来过），分片错误才走重试路径。
  const hasLoadedFragRef = useRef(false);
  // 本次播放的路由模式：由预检决定（直连优先、代理兜底），
  // 预检通过后立即写入，建播放器前已确定。
  // CustomHlsJsLoader 与 ensureVideoSource 按它决定本次请求
  // 是否走代理；directUrl 存本次清单的直连地址，供代理模式
  // 下恢复 response.url（相对分片按它解析）用。
  const playbackRouteRef = useRef<{
    mode: 'direct' | 'proxy';
    directUrl: string;
  }>({ mode: 'direct', directUrl: '' });
  // 控制栏按钮的 DOM（ArtPlayer mounted 回调里拿到，供后续动态改图标/tooltip）
  const bgPlayControlElRef = useRef<HTMLElement | null>(null);
  const sleepControlElRef = useRef<HTMLElement | null>(null);
  const pipControlElRef = useRef<HTMLElement | null>(null);
  // 画中画：是否正处于画中画（悬浮窗）状态 + 失败/不支持时的提示
  const [pipActive, setPipActive] = useState(false);
  const pipActiveRef = useRef(false);
  const [pipTip, setPipTip] = useState<string | null>(null);
  // 自定义控制栏按钮的 DOM（下一集 / 投屏 / 下载，供语言切换时实时改 tooltip）
  const nextEpisodeControlElRef = useRef<HTMLElement | null>(null);
  const castControlElRef = useRef<HTMLElement | null>(null);
  const downloadControlElRef = useRef<HTMLElement | null>(null);

  // 跳过片头片尾配置
  const [skipConfig, setSkipConfig] = useState({
    enable: false,
    intro_time: 0,
    outro_time: 0,
  });
  const skipConfigRef = useRef(skipConfig);
  useEffect(() => {
    skipConfigRef.current = skipConfig;
  }, [
    skipConfig,
    skipConfig.enable,
    skipConfig.intro_time,
    skipConfig.outro_time,
  ]);

  // 跳过检查的时间间隔控制
  const lastSkipCheckRef = useRef(0);

  // 去广告开关（从 localStorage 继承，默认 true）
  const [blockAdEnabled, setBlockAdEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const v = localStorage.getItem('enable_blockad');
      if (v !== null) return v === 'true';
    }
    return true;
  });
  const blockAdEnabledRef = useRef(blockAdEnabled);
  useEffect(() => {
    blockAdEnabledRef.current = blockAdEnabled;
  }, [blockAdEnabled]);

  // 视频基本信息
  const [videoTitle, setVideoTitle] = useState(searchParams.get('title') || '');
  const [videoYear, setVideoYear] = useState(searchParams.get('year') || '');
  const [videoCover, setVideoCover] = useState('');
  // 当前源和ID
  const [currentSource, setCurrentSource] = useState(
    searchParams.get('source') || ''
  );
  const [currentId, setCurrentId] = useState(searchParams.get('id') || '');

  // 搜索所需信息
  const [searchTitle] = useState(searchParams.get('stitle') || '');
  const [searchType] = useState(searchParams.get('stype') || '');

  // 是否需要优选
  const [needPrefer, setNeedPrefer] = useState(
    searchParams.get('prefer') === 'true'
  );
  const needPreferRef = useRef(needPrefer);
  useEffect(() => {
    needPreferRef.current = needPrefer;
  }, [needPrefer]);
  // 集数相关
  const [currentEpisodeIndex, setCurrentEpisodeIndex] = useState(0);

  const currentSourceRef = useRef(currentSource);
  const currentIdRef = useRef(currentId);
  const videoTitleRef = useRef(videoTitle);
  const videoYearRef = useRef(videoYear);
  const detailRef = useRef<SearchResult | null>(detail);
  const currentEpisodeIndexRef = useRef(currentEpisodeIndex);

  // 同步最新值到 refs
  useEffect(() => {
    currentSourceRef.current = currentSource;
    currentIdRef.current = currentId;
    detailRef.current = detail;
    currentEpisodeIndexRef.current = currentEpisodeIndex;
    videoTitleRef.current = videoTitle;
    videoYearRef.current = videoYear;
  }, [
    currentSource,
    currentId,
    detail,
    currentEpisodeIndex,
    videoTitle,
    videoYear,
  ]);

  // 视频播放地址
  const [videoUrl, setVideoUrl] = useState('');

  // 总集数
  const totalEpisodes = detail?.episodes?.length || 0;

  // TMDB 翻译：非中文语言 + 填了 Key 时，标题和简介显示对应语言版本；
  // 否则用中文原文。只换显示文本，搜源、收藏、AI 问片用的仍是中文原标题。
  const tmdbDetail = useTmdbTranslation({
    title: videoTitle || detail?.title || '',
    year: detail?.year || videoYear || '',
    type:
      searchType === 'movie' || searchType === 'tv'
        ? searchType
        : detail?.episodes && detail.episodes.length > 1
          ? 'tv'
          : detail?.episodes && detail.episodes.length === 1
            ? 'movie'
            : '',
  });
  const displayTitle = tmdbDetail?.title || videoTitle || '';
  const displayDesc = tmdbDetail?.overview || detail?.desc || '';

  // 用于记录是否需要在播放器 ready 后跳转到指定进度
  const resumeTimeRef = useRef<number | null>(null);
  // 上次使用的音量，默认 0.7
  const lastVolumeRef = useRef<number>(0.7);
  // 上次使用的播放速率，默认 1.0
  const lastPlaybackRateRef = useRef<number>(1.0);

  // 换源相关状态
  const [availableSources, setAvailableSources] = useState<SearchResult[]>([]);
  const [sourceSearchLoading, setSourceSearchLoading] = useState(false);
  const [sourceSearchError, setSourceSearchError] = useState<string | null>(
    null
  );

  // 优选和测速开关
  const [optimizationEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('enableOptimization');
      if (saved !== null) {
        try {
          return JSON.parse(saved);
        } catch {
          /* ignore */
        }
      }
    }
    return true;
  });

  // 保存优选时的测速结果，避免EpisodeSelector重复测速
  const [precomputedVideoInfo, setPrecomputedVideoInfo] = useState< 
    Map<string, { quality: string; loadSpeed: string; pingTime: number }>
  >(new Map());

  // 折叠状态（仅在 lg 及以上屏幕有效）
  const [isEpisodeSelectorCollapsed, setIsEpisodeSelectorCollapsed] = 
    useState(false);

  // 换源加载状态
  const [isVideoLoading, setIsVideoLoading] = useState(true);
  const [videoLoadingStage, setVideoLoadingStage] = useState<
    'initing' | 'sourceChanging'
  >('initing');

  // 播放进度保存相关
  const saveIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastSaveTimeRef = useRef<number>(0);

  const artPlayerRef = useRef<any>(null);
  const artRef = useRef<HTMLDivElement | null>(null);

  // ----------------------------------------------------------------------------- 
  // 工具函数（Utils）
  // ----------------------------------------------------------------------------- 

  // 播放源优选函数
  const preferBestSource = async (
    sources: SearchResult[]
  ): Promise<SearchResult> => {
    if (sources.length === 1) return sources[0];

    // 测速并发上限 2 个：每个探针都会建 Hls + video，死源还会
    // 触发重试；一次性并发过多会瞬间打爆几十个请求。分批串行，
    // 每批最多 2 个探针。
    const batchSize = 2;
    const allResults: Array<{ 
      source: SearchResult;
      testResult: { quality: string; loadSpeed: string; pingTime: number };
    } | null> = [];

    for (let start = 0; start < sources.length; start += batchSize) {
      const batchSources = sources.slice(start, start + batchSize);
      const batchResults = await Promise.all(
        batchSources.map(async (source) => {
          try {
            // 检查是否有第一集的播放地址
            if (!source.episodes || source.episodes.length === 0) {
              console.warn(`播放源 ${source.source_name} 没有可用的播放地址`);
              return null;
            }

            const episodeUrl = 
              source.episodes.length > 1 
                ? source.episodes[1]
                : source.episodes[0];
            // 测速先直连、再代理：直连通就测直连速度（播放也走
            // 直连），直连不通才测代理；两边都不通该源直接淘汰。
            // 探针内部先预检，死源不会建 Hls。
            const testResult = await getVideoResolutionFromM3u8(
              episodeUrl,
              toVideoProxyUrl(episodeUrl)
            );

            return {
              source,
              testResult,
            };
          } catch (error) {
            return null;
          }
        })
      );
      allResults.push(...batchResults);
    }

    // 等待所有测速完成，包含成功和失败的结果
    // 保存所有测速结果到 precomputedVideoInfo，供 EpisodeSelector 使用（包含错误结果）
    const newVideoInfoMap = new Map< 
      string,
      {
        quality: string;
        loadSpeed: string;
        pingTime: number;
        hasError?: boolean;
      }
    >();
    allResults.forEach((result, index) => {
      const source = sources[index];
      const sourceKey = `${source.source}-${source.id}`;

      if (result) {
        // 成功的结果
        newVideoInfoMap.set(sourceKey, result.testResult);
      }
    });

    // 过滤出成功的结果用于优选计算
    const successfulResults = allResults.filter(Boolean) as Array<{ 
      source: SearchResult;
      testResult: { quality: string; loadSpeed: string; pingTime: number };
    }>;

    setPrecomputedVideoInfo(newVideoInfoMap);

    if (successfulResults.length === 0) {
      console.warn('所有播放源测速都失败，使用第一个播放源');
      return sources[0];
    }

    // 找出所有有效速度的最大值，用于线性映射
    const validSpeeds = successfulResults
      .map((result) => {
        const speedStr = result.testResult.loadSpeed;
        if (speedStr === '未知' || speedStr === '测量中...') return 0;

        const match = speedStr.match(/^([\d.]+)\s*(KB\/s|MB\/s)$/);
        if (!match) return 0;

        const value = parseFloat(match[1]);
        const unit = match[2];
        return unit === 'MB/s' ? value * 1024 : value; // 统一转换为 KB/s
      })
      .filter((speed) => speed > 0);

    const maxSpeed = validSpeeds.length > 0 ? Math.max(...validSpeeds) : 1024; // 默认1MB/s作为基准

    // 找出所有有效延迟的最小值和最大值，用于线性映射
    const validPings = successfulResults
      .map((result) => result.testResult.pingTime)
      .filter((ping) => ping > 0);

    const minPing = validPings.length > 0 ? Math.min(...validPings) : 50;
    const maxPing = validPings.length > 0 ? Math.max(...validPings) : 1000;

    // 计算每个结果的评分
    const resultsWithScore = successfulResults.map((result) => ({
      ...result,
      score: calculateSourceScore(
        result.testResult,
        maxSpeed,
        minPing,
        maxPing
      ),
    }));

    // 按综合评分排序，选择最佳播放源
    resultsWithScore.sort((a, b) => b.score - a.score);

    console.log('播放源评分排序结果:');
    resultsWithScore.forEach((result, index) => {
      console.log(
        `${index + 1}. ${ 
          result.source.source_name
        } - 评分: ${result.score.toFixed(2)} (${result.testResult.quality}, ${ 
          result.testResult.loadSpeed
        }, ${result.testResult.pingTime}ms)`
      );
    });

    return resultsWithScore[0].source;
  };

  // 计算播放源综合评分
  const calculateSourceScore = (
    testResult: { 
      quality: string;
      loadSpeed: string;
      pingTime: number;
    },
    maxSpeed: number,
    minPing: number,
    maxPing: number
  ): number => {
    let score = 0;

    // 分辨率评分 (40% 权重)
    const qualityScore = (() => {
      switch (testResult.quality) {
        case '4K':
          return 100;
        case '2K':
          return 85;
        case '1080p':
          return 75;
        case '720p':
          return 60;
        case '480p':
          return 40;
        case 'SD':
          return 20;
        default:
          return 0;
      }
    })();
    score += qualityScore * 0.4;

    // 下载速度评分 (40% 权重) - 基于最大速度线性映射
    const speedScore = (() => {
      const speedStr = testResult.loadSpeed;
      if (speedStr === '未知' || speedStr === '测量中...') return 30;

      // 解析速度值
      const match = speedStr.match(/^([\d.]+)\s*(KB\/s|MB\/s)$/);
      if (!match) return 30;

      const value = parseFloat(match[1]);
      const unit = match[2];
      const speedKBps = unit === 'MB/s' ? value * 1024 : value;

      // 基于最大速度线性映射，最高100分
      const speedRatio = speedKBps / maxSpeed;
      return Math.min(100, Math.max(0, speedRatio * 100));
    })();
    score += speedScore * 0.4;

    // 网络延迟评分 (20% 权重) - 基于延迟范围线性映射
    const pingScore = (() => {
      const ping = testResult.pingTime;
      if (ping <= 0) return 0; // 无效延迟给默认分

      // 如果所有延迟都相同，给满分
      if (maxPing === minPing) return 100;

      // 线性映射：最低延迟=100分，最高延迟=0分
      const pingRatio = (maxPing - ping) / (maxPing - minPing);
      return Math.min(100, Math.max(0, pingRatio * 100));
    })();
    score += pingScore * 0.2;

    return Math.round(score * 100) / 100; // 保留两位小数
  };

  // 更新视频地址
  const updateVideoUrl = (
    detailData: SearchResult | null,
    episodeIndex: number
  ) => {
    if (
      !detailData ||
      !detailData.episodes ||
      episodeIndex >= detailData.episodes.length
    ) {
      setVideoUrl('');
      return;
    }
    const newUrl = detailData?.episodes[episodeIndex] || '';
    if (newUrl !== videoUrl) {
      setVideoUrl(newUrl);
    }
  };

  const ensureVideoSource = (video: HTMLVideoElement | null, url: string) => {
    if (!video || !url) return;
    // hls.js 托管的 video 不要追加 <source>：hls.destroy() 后
    // 残留的 <source> 会让安卓 WebView 触发原生 HLS 加载，与
    // hls.js 的 MediaSource 加载来回切换，几轮拆建拖垮媒体管线
    // 导致整页崩溃。<source> 只对真正走原生播放（没有 hls.js
    // 接管）时有用。
    if (!video.hls) {
      // <source> 是原生播放 / AirPlay 的回退路径，按预检选定的
      // 模式走：代理模式才改写为代理地址，直连模式直接用原始
      // 地址。toVideoProxyUrl 对已是代理地址的 URL 是幂等的
      // （原样返回），所以代理模式下传已代理的地址也不会套两层。
      const srcUrl =
        playbackRouteRef.current.mode === 'proxy'
          ? toVideoProxyUrl(url)
          : url;
      const sources = Array.from(video.getElementsByTagName('source'));
      const existed = sources.some(
        (s) => s.getAttribute('src') === srcUrl
      );
      if (!existed) {
        // 移除旧的 source，保持唯一
        sources.forEach((s) => s.remove());
        const sourceEl = document.createElement('source');
        sourceEl.src = srcUrl;
        video.appendChild(sourceEl);
      }
    }

    // 始终允许远程播放（AirPlay / Cast）
    video.disableRemotePlayback = false;
    // 如果曾经有禁用属性，移除之
    if (video.hasAttribute('disableRemotePlayback')) {
      video.removeAttribute('disableRemotePlayback');
    }
  };

  // 去广告相关函数
  function filterAdsFromM3U8(m3u8Content: string): string {
    if (!m3u8Content) return '';

    // 按行分割M3U8内容
    const lines = m3u8Content.split('\n');
    const filteredLines = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // 只过滤#EXT-X-DISCONTINUITY标识
      if (!line.includes('#EXT-X-DISCONTINUITY')) {
        filteredLines.push(line);
      }
    }

    return filteredLines.join('\n');
  }

  // 跳过片头片尾配置相关函数
  const handleSkipConfigChange = async (newConfig: { 
    enable: boolean;
    intro_time: number;
    outro_time: number;
  }) => {
    if (!currentSourceRef.current || !currentIdRef.current) return;

    try {
      setSkipConfig(newConfig);
      if (!newConfig.enable && !newConfig.intro_time && !newConfig.outro_time) {
        await deleteSkipConfig(currentSourceRef.current, currentIdRef.current);
        artPlayerRef.current.setting.update({
          name: '跳过片头片尾',
          html: t('playerSkipIntroOutro'),
          switch: skipConfigRef.current.enable,
          onSwitch: function (item: any) {
            const newConfig = {
              ...skipConfigRef.current,
              enable: !item.switch,
            };
            handleSkipConfigChange(newConfig);
            return !item.switch;
          },
        });
        artPlayerRef.current.setting.update({
          name: '设置片头',
          html: t('playerSetIntro'),
          icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="5" cy="12" r="2" fill="#ffffff"/><path d="M9 12L17 12" stroke="#ffffff" stroke-width="2"/><path d="M17 6L17 18" stroke="#ffffff" stroke-width="2"/></svg>',
          tooltip:
            skipConfigRef.current.intro_time === 0
              ? t('playerSetIntroTime')
              : `${formatTime(skipConfigRef.current.intro_time)}`,
          onClick: function () {
            const currentTime = artPlayerRef.current?.currentTime || 0;
            if (currentTime > 0) {
              const newConfig = {
                ...skipConfigRef.current,
                intro_time: currentTime,
              };
              handleSkipConfigChange(newConfig);
              return `${formatTime(currentTime)}`;
            }
          },
        });
        artPlayerRef.current.setting.update({
          name: '设置片尾',
          html: t('playerSetOutro'),
          icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M7 6L7 18" stroke="#ffffff" stroke-width="2"/><path d="M7 12L15 12" stroke="#ffffff" stroke-width="2"/><circle cx="19" cy="12" r="2" fill="#ffffff"/></svg>',
          tooltip:
            skipConfigRef.current.outro_time >= 0
              ? t('playerSetOutroTime')
              : `-${formatTime(-skipConfigRef.current.outro_time)}`,
          onClick: function () {
            const outroTime =
              -( 
                artPlayerRef.current?.duration -
                artPlayerRef.current?.currentTime
              ) || 0;
            if (outroTime < 0) {
              const newConfig = {
                ...skipConfigRef.current,
                outro_time: outroTime,
              };
              handleSkipConfigChange(newConfig);
              return `-${formatTime(-outroTime)}`;
            }
          },
        });
      } else {
        await saveSkipConfig(
          currentSourceRef.current,
          currentIdRef.current,
          newConfig
        );
      }
      console.log('跳过片头片尾配置已保存:', newConfig);
    } catch (err) {
      console.error('保存跳过片头片尾配置失败:', err);
    }
  };

  const formatTime = (seconds: number): string => {
    if (seconds === 0) return '00:00';

    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = Math.round(seconds % 60);

    if (hours === 0) {
      // 不到一小时，格式为 00:00
      return `${minutes.toString().padStart(2, '0')}:${remainingSeconds
        .toString()
        .padStart(2, '0')}`;
    } else {
      // 超过一小时，格式为 00:00:00
      return `${hours.toString().padStart(2, '0')}:${minutes
        .toString()
        .padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
    }
  };

  class CustomHlsJsLoader extends Hls.DefaultConfig.loader {
    constructor(config: any) {
      super(config);
      const load = this.load.bind(this);
      this.load = function (context: any, config: any, callbacks: any) {
        // 只有代理模式才改写为代理地址：直连模式直接请求原始
        // 地址（用户手机上直连是通的，代理出口反而被 CDN 屏蔽）。
        // 代理模式下 manifest 请求地址本身已是代理地址（播放器
        // URL 就是代理地址，toVideoProxyUrl 幂等，不再改写）；
        // 分片地址按恢复后的 response.url 解析为直连地址，
        // 在这里统一改写为代理。记录原始地址，供 manifest
        // 解析时恢复 base URL 用。
        const originalUrl: string = context.url;
        const useProxy = playbackRouteRef.current.mode === 'proxy';
        const proxiedUrl = useProxy
          ? toVideoProxyUrl(originalUrl)
          : originalUrl;
        if (proxiedUrl !== originalUrl) {
          context.url = proxiedUrl;
        }
        // 拦截manifest和level请求
        if (
          (context as any).type === 'manifest' ||
          (context as any).type === 'level'
        ) {
          const onSuccess = callbacks.onSuccess;
          callbacks.onSuccess = function (
            response: any,
            stats: any,
            context: any,
            networkDetails: any
          ) {
            // 代理模式才恢复 response.url 为直连地址：hls.js 用它
            // 作解析 manifest 的 base URL；若用代理地址，相对分
            // 片会解析成 /api/seg.ts 这种不存在的路径。第一级
            // manifest 请求地址本身是代理地址时，用预检存下
            // 的直连清单地址；其余请求 originalUrl 已是直连
            // 地址。恢复后相对分片按原始 CDN 目录解析，再经
            // 本 loader 改写走代理。直连模式不恢复（已是直连
            // 地址，且保留重定向后的实际地址）。
            if (response && useProxy) {
              const directUrl = isVideoProxyUrl(originalUrl)
                ? playbackRouteRef.current.directUrl || originalUrl
                : originalUrl;
              response.url = directUrl;
            }
            // 如果是m3u8文件，处理内容以移除广告分段（仅去广告开启时）
            if (
              blockAdEnabledRef.current &&
              response.data &&
              typeof response.data === 'string'
            ) {
              // 过滤掉广告段 - 实现更精确的广告过滤逻辑
              response.data = filterAdsFromM3U8(response.data);
            }
            return onSuccess(response, stats, context, networkDetails);
          };
        }
        // 执行原始load方法
        load(context, config, callbacks);
      };
    }
  }

  // 当集数索引变化时自动更新视频地址
  useEffect(() => {
    updateVideoUrl(detail, currentEpisodeIndex);
  }, [detail, currentEpisodeIndex]);

  // 进入页面时直接获取全部源信息
  useEffect(() => {
    const fetchSourceDetail = async (
      source: string,
      id: string
    ): Promise<SearchResult[]> => {
      try {
        const detailResponse = await fetch(
          `/api/detail?source=${source}&id=${id}`
        );
        if (!detailResponse.ok) {
          throw new Error(t('playerFetchDetailFailed'));
        }
        const detailData = (await detailResponse.json()) as SearchResult;
        setAvailableSources([detailData]);
        return [detailData];
      } catch (err) {
        console.error('获取视频详情失败:', err);
        return [];
      } finally {
        setSourceSearchLoading(false);
      }
    };
    const fetchSourcesData = async (query: string): Promise<SearchResult[]> => {
      // 根据搜索词获取全部源信息
      try {
        const response = await fetch(
          `/api/search?q=${encodeURIComponent(query.trim())}`
        );
        if (!response.ok) {
          throw new Error(t('playerSearchFailed'));
        }
        const data = await response.json();

        // 处理搜索结果，根据规则过滤
        const results = data.results.filter(
          (result: SearchResult) =>
            result.title.replaceAll(' ',
            '').toLowerCase() ===
              videoTitleRef.current.replaceAll(' ',
              '').toLowerCase() &&
            (videoYearRef.current
              ? result.year.toLowerCase() === videoYearRef.current.toLowerCase()
              : true) &&
            (searchType
              ? (searchType === 'tv' && result.episodes.length > 1) ||
                (searchType === 'movie' && result.episodes.length === 1)
              : true)
        );
        setAvailableSources(results);
        return results;
      } catch (err) {
        setSourceSearchError(
          err instanceof Error ? err.message : t('playerSearchFailed')
        );
        setAvailableSources([]);
        return [];
      } finally {
        setSourceSearchLoading(false);
      }
    };

    const initAll = async () => {
      if (!currentSource && !currentId && !videoTitle && !searchTitle) {
        setError(t('playerMissingParams'));
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadingStage(currentSource && currentId ? 'fetching' : 'searching');
      setLoadingMessage(
        currentSource && currentId
          ? t('playerFetchingDetail')
          : t('playerSearchingSourcesIcon')
      );

      let sourcesInfo = await fetchSourcesData(searchTitle || videoTitle);
      if (
        currentSource &&
        currentId &&
        !sourcesInfo.some(
          (source) => source.source === currentSource && source.id === currentId
        )
      ) {
        sourcesInfo = await fetchSourceDetail(currentSource, currentId);
      }
      if (sourcesInfo.length === 0) {
        setError(t('playerNoResults'));
        setLoading(false);
        return;
      }

      let detailData: SearchResult = sourcesInfo[0];
      // 指定源和id且无需优选
      if (currentSource && currentId && !needPreferRef.current) {
        const target = sourcesInfo.find(
          (source) => source.source === currentSource && source.id === currentId
        );
        if (target) {
          detailData = target;
        } else {
          setError(t('playerNoResults'));
          setLoading(false);
          return;
        }
      }

      // 未指定源和 id 或需要优选，且开启优选开关
      if (
        (!currentSource || !currentId || needPreferRef.current) &&
        optimizationEnabled
      ) {
        setLoadingStage('preferring');
        setLoadingMessage(t('playerPreferringSource'));

        detailData = await preferBestSource(sourcesInfo);
      }

      console.log(detailData.source, detailData.id);

      setNeedPrefer(false);
      setCurrentSource(detailData.source);
      setCurrentId(detailData.id);
      setVideoYear(detailData.year);
      setVideoTitle(detailData.title || videoTitleRef.current);
      setVideoCover(detailData.poster);
      setDetail(detailData);
      if (currentEpisodeIndex >= detailData.episodes.length) {
        setCurrentEpisodeIndex(0);
      }

      // 规范URL参数
      const newUrl = new URL(window.location.href);
      newUrl.searchParams.set('source', detailData.source);
      newUrl.searchParams.set('id', detailData.id);
      newUrl.searchParams.set('year', detailData.year);
      newUrl.searchParams.delete('prefer');
      window.history.replaceState({}, '', newUrl.toString());

      setLoadingStage('ready');
      setLoadingMessage(t('playerReadyToPlay'));

      // 短暂延迟让用户看到完成状态
      setTimeout(() => {
        setLoading(false);
      }, 1000);
    };

    initAll();
  }, []);

  // 播放记录处理
  useEffect(() => {
    // 仅在初次挂载时检查播放记录
    const initFromHistory = async () => {
      if (!currentSource || !currentId) return;

      try {
        const allRecords = await getAllPlayRecords();
        const key = generateStorageKey(currentSource, currentId);
        const record = allRecords[key];

        if (record) {
          const targetIndex = record.index - 1;
          const targetTime = record.play_time;

          // 更新当前选集索引
          if (targetIndex !== currentEpisodeIndex) {
            setCurrentEpisodeIndex(targetIndex);
          }

          // 保存待恢复的播放进度，待播放器就绪后跳转
          resumeTimeRef.current = targetTime;
        }
      } catch (err) {
        console.error('读取播放记录失败:', err);
      }
    };

    initFromHistory();
  }, []);

  // 跳过片头片尾配置处理
  useEffect(() => {
    // 仅在初次挂载时检查跳过片头片尾配置
    const initSkipConfig = async () => {
      if (!currentSource || !currentId) return;

      try {
        const config = await getSkipConfig(currentSource, currentId);
        if (config) {
          setSkipConfig(config);
        }
      } catch (err) {
        console.error('读取跳过片头片尾配置失败:', err);
      }
    };

    initSkipConfig();
  }, []);

  // 处理换源
  const handleSourceChange = async (
    newSource: string,
    newId: string,
    newTitle: string
  ) => {
    try {
      // 显示换源加载状态
      setVideoLoadingStage('sourceChanging');
      setIsVideoLoading(true);

      // 记录当前播放进度（仅在同一集数切换时恢复）
      const currentPlayTime = artPlayerRef.current?.currentTime || 0;
      console.log('换源前当前播放时间:', currentPlayTime);

      // 清除前一个历史记录
      if (currentSourceRef.current && currentIdRef.current) {
        try {
          await deletePlayRecord(
            currentSourceRef.current,
            currentIdRef.current
          );
          console.log('已清除前一个播放记录');
        } catch (err) {
          console.error('清除播放记录失败:', err);
        }
      }

      // 清除并设置下一个跳过片头片尾配置
      if (currentSourceRef.current && currentIdRef.current) {
        try {
          await deleteSkipConfig(
            currentSourceRef.current,
            currentIdRef.current
          );
          await saveSkipConfig(newSource, newId, skipConfigRef.current);
        } catch (err) {
          console.error('清除跳过片头片尾配置失败:', err);
        }
      }

      const newDetail = availableSources.find(
        (source) => source.source === newSource && source.id === newId
      );
      if (!newDetail) {
        setError(t('playerNoResults'));
        return;
      }

      // 尝试跳转到当前正在播放的集数
      let targetIndex = currentEpisodeIndex;

      // 如果当前集数超出新源的范围，则跳转到第一集
      if (!newDetail.episodes || targetIndex >= newDetail.episodes.length) {
        targetIndex = 0;
      }

      // 如果仍然是同一集数且播放进度有效，则在播放器就绪后恢复到原始进度
      if (targetIndex !== currentEpisodeIndex) {
        resumeTimeRef.current = 0;
      } else if (
        (!resumeTimeRef.current || resumeTimeRef.current === 0) &&
        currentPlayTime > 1
      ) {
        resumeTimeRef.current = currentPlayTime;
      }

      // 更新URL参数（不刷新页面）
      const newUrl = new URL(window.location.href);
      newUrl.searchParams.set('source', newSource);
      newUrl.searchParams.set('id', newId);
      newUrl.searchParams.set('year', newDetail.year);
      window.history.replaceState({}, '', newUrl.toString());

      setVideoTitle(newDetail.title || newTitle);
      setVideoYear(newDetail.year);
      setVideoCover(newDetail.poster);
      setCurrentSource(newSource);
      setCurrentId(newId);
      setDetail(newDetail);
      setCurrentEpisodeIndex(targetIndex);
    } catch (err) {
      // 隐藏换源加载状态
      setIsVideoLoading(false);
      setError(err instanceof Error ? err.message : t('playerSwitchSourceFailed'));
    }
  };

  useEffect(() => {
    document.addEventListener('keydown', handleKeyboardShortcuts);
    return () => {
      document.removeEventListener('keydown', handleKeyboardShortcuts);
    };
  }, []);

  // --------------------------------------------------------------------------- 
  // 集数切换
  // --------------------------------------------------------------------------- 
  // 处理集数切换
  const handleEpisodeChange = (episodeNumber: number) => {
    if (episodeNumber >= 0 && episodeNumber < totalEpisodes) {
      // 在更换集数前保存当前播放进度
      if (artPlayerRef.current && artPlayerRef.current.paused) {
        saveCurrentPlayProgress();
      }
      setCurrentEpisodeIndex(episodeNumber);
    }
  };

  const handlePreviousEpisode = () => {
    const d = detailRef.current;
    const idx = currentEpisodeIndexRef.current;
    if (d && d.episodes && idx > 0) {
      if (artPlayerRef.current && !artPlayerRef.current.paused) {
        saveCurrentPlayProgress();
      }
      setCurrentEpisodeIndex(idx - 1);
    }
  };

  const handleNextEpisode = () => {
    const d = detailRef.current;
    const idx = currentEpisodeIndexRef.current;
    if (d && d.episodes && idx < d.episodes.length - 1) {
      if (artPlayerRef.current && !artPlayerRef.current.paused) {
        saveCurrentPlayProgress();
      }
      setCurrentEpisodeIndex(idx + 1);
    }
  };

  // --------------------------------------------------------------------------- 
  // 键盘快捷键
  // --------------------------------------------------------------------------- 
  // 处理全局快捷键
  const handleKeyboardShortcuts = (e: KeyboardEvent) => {
    // 忽略输入框中的按键事件
    if (
      (e.target as HTMLElement).tagName === 'INPUT' ||
      (e.target as HTMLElement).tagName === 'TEXTAREA'
    )
      return;

    // Alt + 左箭头 = 上一集
    if (e.altKey && e.key === 'ArrowLeft') {
      if (detailRef.current && currentEpisodeIndexRef.current > 0) {
        handlePreviousEpisode();
        e.preventDefault();
      }
    }

    // Alt + 右箭头 = 下一集
    if (e.altKey && e.key === 'ArrowRight') {
      const d = detailRef.current;
      const idx = currentEpisodeIndexRef.current;
      if (d && idx < d.episodes.length - 1) {
        handleNextEpisode();
        e.preventDefault();
      }
    }

    // 左箭头 = 快退
    if (!e.altKey && e.key === 'ArrowLeft') {
      if (artPlayerRef.current && artPlayerRef.current.currentTime > 5) {
        artPlayerRef.current.currentTime -= 10;
        e.preventDefault();
      }
    }

    // 右箭头 = 快进
    if (!e.altKey && e.key === 'ArrowRight') {
      if (
        artPlayerRef.current &&
        artPlayerRef.current.currentTime < artPlayerRef.current.duration - 5
      ) {
        artPlayerRef.current.currentTime += 10;
        e.preventDefault();
      }
    }

    // 上箭头 = 音量+
    if (e.key === 'ArrowUp') {
      if (artPlayerRef.current && artPlayerRef.current.volume < 1) {
        artPlayerRef.current.volume =
          Math.round((artPlayerRef.current.volume + 0.1) * 10) / 10;
        artPlayerRef.current.notice.show = t('playerVolume').replace(
          '{value}',
          String(Math.round(artPlayerRef.current.volume * 100))
        );
        e.preventDefault();
      }
    }

    // 下箭头 = 音量-
    if (e.key === 'ArrowDown') {
      if (artPlayerRef.current && artPlayerRef.current.volume > 0) {
        artPlayerRef.current.volume =
          Math.round((artPlayerRef.current.volume - 0.1) * 10) / 10;
        artPlayerRef.current.notice.show = t('playerVolume').replace(
          '{value}',
          String(Math.round(artPlayerRef.current.volume * 100))
        );
        e.preventDefault();
      }
    }

    // 空格 = 播放/暂停
    if (e.key === ' ') {
      if (artPlayerRef.current) {
        artPlayerRef.current.toggle();
        e.preventDefault();
      }
    }

    // f 键 = 切换全屏
    if (e.key === 'f' || e.key === 'F') {
      if (artPlayerRef.current) {
        artPlayerRef.current.fullscreen = !artPlayerRef.current.fullscreen;
        e.preventDefault();
      }
    }
  };

  // --------------------------------------------------------------------------- 
  // 播放记录相关
  // --------------------------------------------------------------------------- 
  // 保存播放进度
  const saveCurrentPlayProgress = async () => {
    if (
      !artPlayerRef.current ||
      !currentSourceRef.current ||
      !currentIdRef.current ||
      !videoTitleRef.current ||
      !detailRef.current?.source_name
    ) {
      return;
    }

    const player = artPlayerRef.current;
    const currentTime = player.currentTime || 0;
    const duration = player.duration || 0;

    // 如果播放时间太短（少于5秒）或者视频时长无效，不保存
    if (currentTime < 1 || !duration) {
      return;
    }

    try {
      await savePlayRecord(currentSourceRef.current, currentIdRef.current, {
        title: videoTitleRef.current,
        source_name: detailRef.current?.source_name || '',
        year: detailRef.current?.year,
        cover: detailRef.current?.poster || '',
        index: currentEpisodeIndexRef.current + 1, // 转换为1基索引
        total_episodes: detailRef.current?.episodes.length || 1,
        play_time: Math.floor(currentTime),
        total_time: Math.floor(duration),
        save_time: Date.now(),
        search_title: searchTitle,
      });

      lastSaveTimeRef.current = Date.now();
      console.log('播放进度已保存:', {
        title: videoTitleRef.current,
        episode: currentEpisodeIndexRef.current + 1,
        year: detailRef.current?.year,
        progress: `${Math.floor(currentTime)}/${Math.floor(duration)}`,
      });
    } catch (err) {
      console.error('保存播放进度失败:', err);
    }
  };

  useEffect(() => {
    // 页面即将卸载时保存播放进度
    const handleBeforeUnload = () => {
      saveCurrentPlayProgress();
    };

    // 页面可见性变化时保存播放进度
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        saveCurrentPlayProgress();
      } else if (document.visibilityState === 'visible') {
        // 后台切集时自动播放被浏览器拦下过：回到前台再试一次
        if (
          autoPlayBlockedRef.current &&
          backgroundPlayRef.current &&
          !sleepTimerFiredRef.current &&
          artPlayerRef.current &&
          artPlayerRef.current.paused
        ) {
          try {
            const p = artPlayerRef.current.play() as unknown;
            if (p && typeof (p as Promise<void>).then === 'function') {
              (p as Promise<void>)
                .then(() => {
                  autoPlayBlockedRef.current = false;
                })
                .catch(() => {
                  /* 仍被拦，下次回来再试 */
                });
            } else {
              autoPlayBlockedRef.current = false;
            }
          } catch {
            /* ignore */
          }
        }
      }
    };

    // 添加事件监听器
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      // 清理事件监听器
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentEpisodeIndex, detail, artPlayerRef.current]);

  // 清理定时器
  useEffect(() => {
    return () => {
      if (saveIntervalRef.current) {
        clearInterval(saveIntervalRef.current);
      }
    };
  }, []);

  // --------------------------------------------------------------------------- 
  // 收藏相关
  // --------------------------------------------------------------------------- 
  // 每当 source 或 id 变化时检查收藏状态
  useEffect(() => {
    if (!currentSource || !currentId) return;
    (async () => {
      try {
        const fav = await isFavorited(currentSource, currentId);
        setFavorited(fav);
      } catch (err) {
        console.error('检查收藏状态失败:', err);
      }
    })();
  }, [currentSource, currentId]);

  // 监听收藏数据更新事件
  useEffect(() => {
    if (!currentSource || !currentId) return;

    const unsubscribe = subscribeToDataUpdates(
      'favoritesUpdated',
      (favorites: Record<string, any>) => {
        const key = generateStorageKey(currentSource, currentId);
        const isFav = !!favorites[key];
        setFavorited(isFav);
      }
    );

    return unsubscribe;
  }, [currentSource, currentId]);

  // 切换收藏
  const handleToggleFavorite = async () => {
    if (
      !videoTitleRef.current ||
      !detailRef.current ||
      !currentSourceRef.current ||
      !currentIdRef.current
    )
      return;

    try {
      if (favorited) {
        // 如果已收藏，删除收藏
        await deleteFavorite(currentSourceRef.current, currentIdRef.current);
        setFavorited(false);
      } else {
        // 如果未收藏，添加收藏
        await saveFavorite(currentSourceRef.current, currentIdRef.current, {
          title: videoTitleRef.current,
          source_name: detailRef.current?.source_name || '',
          year: detailRef.current?.year,
          cover: detailRef.current?.poster || '',
          total_episodes: detailRef.current?.episodes.length || 1,
          save_time: Date.now(),
          search_title: searchTitle,
        });
        setFavorited(true);
      }
    } catch (err) {
      console.error('切换收藏失败:', err);
    }
  };

  useEffect(() => {
    if (
      !Artplayer ||
      !Hls ||
      !videoUrl ||
      loading ||
      currentEpisodeIndex === null ||
      !artRef.current
    ) {
      return;
    }

    // 新一集 / 新播放器：允许兜底 play() 再尝试一次（每集最多一次）
    bgAutoPlayTriedRef.current = false;
    // 新一集 / 新播放器：死源计数清零（同一地址的失败计数只在
    // 同一播放器实例的重试周期内有效）
    manifestFailRef.current = { url: '', count: 0 };
    // 建 Hls 计数也清零：新播放器实例从 0 开始计；死循环的
    // 兜底靠同一实例内累计到 6 次触发，跨实例不累计（否则
    // 反复开关去广告重建播放器也会撞上限）。分片成功加载
    // 时 FRAG_LOADED 里也会清零。
    hlsCreateCountRef.current = { url: '', count: 0 };
    hasLoadedFragRef.current = false;

    // 确保选集索引有效
    if (
      !detail ||
      !detail.episodes ||
      currentEpisodeIndex >= detail.episodes.length ||
      currentEpisodeIndex < 0
    ) {
      setError(
        t('playerInvalidEpisodeIndex').replace(
          '{total}',
          String(totalEpisodes)
        )
      );
      return;
    }

    if (!videoUrl) {
      setError(t('playerInvalidVideoUrl'));
      return;
    }
    console.log(videoUrl);

    // artRef.current 在 effect 入口已判空（!artRef.current 时提前
    // return），但 TS 的窄化进不了 async 闭包；先存到局部变量，
    // initPlayer 里用它做播放器容器。
    const container = artRef.current;

    // 预检取消标记：URL/开关变化或组件卸载时，丢弃已在途的
    // 预检结果，不对旧地址建播放器、不对已卸载组件 setState。
    let cancelled = false;

    // 安全拆 Hls：所有“同步销毁旧 Hls”的地方都要走这里，不要
    // 直接调 video.hls.destroy()。原因：destroy() 里 detachMedia
    // 会调 media.load()，如果 video 上还残留 <source>，安卓
    // WebView 会立刻拿它触发原生 HLS 加载（桌面 Chrome 没有
    // 原生 HLS，所以同样代码在桌面不崩，在安卓上却会与下一轮
    // hls.js 的 MediaSource 加载来回切换，几轮拆建拖垮媒体管线
    // 导致整页崩溃）。所以先清 <source>、断开 video.hls 引用，
    // 再 destroy。destroyHlsAsync（ERROR 处理里）是另一条路：
    // 它为了等当前事件分发完成才把 destroy 挪到 setTimeout(0)，
    // 那里已经先清了 <source>，不用改。
    const teardownHls = (videoEl: HTMLVideoElement | null) => {
      if (!videoEl) return;
      const old = (videoEl as any).hls;
      Array.from(videoEl.getElementsByTagName('source')).forEach((s) =>
        s.remove()
      );
      (videoEl as any).hls = undefined;
      if (old) {
        try {
          old.destroy();
        } catch {
          /* ignore */
        }
      }
    };

    const initPlayer = async () => {
      // 本次播放的实际地址：预检先直连、再代理，返回通过的模式。
      // 直连用原始地址，代理用代理地址；两边都不通才报错。
      // 非 m3u8 直链不预检，默认直连。
      // 死源预检：只对 m3u8 地址做；mp4 等直链由原生播放，
      // 不走 HLS，直接建播放器。预检失败（清单取不到）时
      // 直接报错、不建播放器、不建任何 Hls：死源一旦走到
      // ArtPlayer/Hls 就会立刻拖垮渲染器（已实测 3/3 崩页）。
      let playbackUrl = videoUrl;
      if (isM3u8Url(videoUrl)) {
        const mode = await preflightM3u8Mode(
          videoUrl,
          toVideoProxyUrl(videoUrl),
          10000
        );
        if (cancelled) return;
        if (!mode) {
          console.log('视频源不可用（预检失败），不创建播放器');
          setError(t('playerCreateFailed'));
          return;
        }
        playbackRouteRef.current = { mode, directUrl: videoUrl };
        playbackUrl =
          mode === 'proxy' ? toVideoProxyUrl(videoUrl) : videoUrl;
      } else {
        playbackRouteRef.current = { mode: 'direct', directUrl: videoUrl };
      }
      if (cancelled) return;

      // 检测是否为WebKit浏览器
      const isWebkit =
        typeof window !== 'undefined' &&
        typeof (window as any).webkitConvertPointFromNodeToPage === 'function';

    // 非WebKit浏览器且播放器已存在，使用switch方法切换
    if (!isWebkit && artPlayerRef.current) {
      artPlayerRef.current.switch = playbackUrl;
      artPlayerRef.current.title = `${videoTitle} - ${t(
        'episodeLabel'
      ).replace('{n}', String(currentEpisodeIndex + 1))}`;
      artPlayerRef.current.poster = videoCover;
      // 对照测试证明：这里必须调 ensureVideoSource。删掉它之后
      // 云端 4/4 崩页（1fdbd191），旧版 0/4 崩——<source> 是
      // 兜底加载路径，缺了它播放器创建即崩。customType 内部在
      // video.hls = hls 之后也会调一次（那时守卫生效不重复加）。
      ensureVideoSource(artPlayerRef.current.video, playbackUrl);
      return;
    }

    // WebKit浏览器或首次创建：销毁之前的播放器实例并创建新的
    if (artPlayerRef.current) {
      // 先清 <source> 再拆（见 effect 顶部的 teardownHls 说明）：
      // 否则 ArtPlayer.destroy() 的 reset() 会触发 video.load()，
      // 拿残留 <source> 在安卓上起原生 HLS 加载。
      teardownHls(artPlayerRef.current.video);
      // 销毁播放器实例
      artPlayerRef.current.destroy();
      artPlayerRef.current = null;
    }

    try {
      // 创建新的播放器实例
      Artplayer.PLAYBACK_RATE = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
      Artplayer.USE_RAF = true;

      artPlayerRef.current = new Artplayer({
        container: container,
        url: playbackUrl,
        poster: videoCover,
        volume: 0.7,
        isLive: false,
        muted: false,
        autoplay: true,
        pip: true,
        autoSize: false,
        autoMini: false,
        screenshot: false,
        setting: true,
        loop: false,
        flip: false,
        playbackRate: true,
        aspectRatio: false,
        fullscreen: true,
        fullscreenWeb: true,
        subtitleOffset: false,
        miniProgressBar: false,
        mutex: true,
        playsInline: true,
        autoPlayback: false,
        airplay: true,
        theme: '#22c55e',
        lang: ARTPLAYER_LANG_MAP[language],
        // ArtPlayer 内置控件（播放/暂停、音量、全屏等）的语言字典
        i18n: ARTPLAYER_I18N,
        hotkey: false,
        fastForward: true,
        autoOrientation: true,
        lock: true,
        moreVideoAttr: {
          crossOrigin: 'anonymous',
        },
        // HLS 支持配置
        customType: {
          m3u8: function (video: HTMLVideoElement, url: string) {
            if (!Hls) {
              console.error('HLS.js 未加载');
              return;
            }

            // 重连 / 切源时旧 Hls 还在：走 teardownHls 先清
            // <source> 再拆（见 effect 顶部的说明）。直接调
            // destroy() 的话，detach 的 media.load() 会拿残留
            // <source> 在安卓上触发原生 HLS 加载。
            if (video.hls) {
              teardownHls(video);
            }
            // 已知死源：同一地址的 manifest 已快速失败 3 次以上，
            // 说明源站永久不可用。ArtPlayer 的 video:error 会重试
            // url（最多 5 次），每次都会重新触发 customType；
            // 不再新建 Hls，改走原生 src 直接报错一次，让
            // ArtPlayer 显示失败即可，避免对死源反复建 Hls。
            if (
              manifestFailRef.current.url === url &&
              manifestFailRef.current.count >= 3
            ) {
              // 旧 Hls 已销毁，清除引用，避免后续误操作已销毁的实例
              (video as any).hls = undefined;
              // 清掉残留的 <source>，保证原生回退时只有一个源
              // （video.src），不让原生 HLS 与 <source> 双路并起。
              Array.from(video.getElementsByTagName('source')).forEach(
                (s) => s.remove()
              );
              // 直连、代理都直接报错，不再把地址喂给原生 video.src：
              // 清单已确认死亡，代理同样会被 CDN 403（返回 JSON
              // 错误体），原生加载 JSON 只会再失败一次，还会在
              // 安卓上触发原生 HLS 加载 → video:error → ArtPlayer
              // 重连 → 又回到这里，无限循环拖垮渲染器。
              video.removeAttribute('src');
              setError(t('playerCreateFailed'));
              return;
            }
            // 建 Hls 总计数兜底（按 URL 累计）：ArtPlayer 的重连
            // 计数遇 canplay 就清零，销毁/重建循环实际无界；同一
            // URL 累计超过 6 次就不再创建，直接报错，不建 Hls、
            // 不 attachMedia，让无限循环变成可显示的报错页。
            if (hlsCreateCountRef.current.url === url) {
              hlsCreateCountRef.current.count += 1;
            } else {
              hlsCreateCountRef.current = { url, count: 1 };
            }
            if (hlsCreateCountRef.current.count > 6) {
              (video as any).hls = undefined;
              setError(t('playerCreateFailed'));
              return;
            }
            const hls = new Hls({
              debug: false, // 关闭日志
              enableWorker: true, // WebWorker 解码，降低主线程压力
              lowLatencyMode: false, // 点播不使用 LL-HLS，保证缓冲充足

              /* 缓冲/内存相关 */
              maxBufferLength: 60, // 前向缓冲最大 60s，播放更稳
              backBufferLength: 60, // 保留 60s 已播放内容，便于回退
              maxBufferSize: 200 * 1000 * 1000, // 约 200MB，超出后触发清理
              startFragPrefetch: true, // 预取分片，减少切换卡顿
              capLevelToPlayerSize: true, // 按播放器尺寸限制码率，降低解码压力

              /* 重试/超时：manifest / level 失败由下方 ERROR 处理
                 直接快速失败（不重试），这里只给一次内部重试机会，
                 避免 hls.js 在死源上先内部空转 6 次；分片错误也收紧。 */
              fragLoadingMaxRetry: 3,
              fragLoadingRetryDelay: 500,
              fragLoadingMaxRetryTimeout: 10000,
              manifestLoadingMaxRetry: 1,
              manifestLoadingRetryDelay: 500,
              levelLoadingMaxRetry: 1,

              /* 自定义loader：始终使用（不论去广告开关），因为代理
                 路由在它里面；去广告过滤在 loader 内部按开关决定。 */
              loader: CustomHlsJsLoader,
            });

            hls.loadSource(url);
            hls.attachMedia(video);
            video.hls = hls;

            hls.on(Hls.Events.FRAG_LOADED, () => {
              hasLoadedFragRef.current = true;
              // 分片成功加载说明源是活的，建 Hls 计数清零：
              // 正常看片（切源/开关去广告重建播放器）不会累计
              // 撞上限；只有分片一直加载不出来的死循环才会累计到 6 次。
              hlsCreateCountRef.current = { url, count: 0 };
            });

            ensureVideoSource(video, url);

            // destroy() 之后清掉残留的 <source> 并移除 src 属性：
            // 否则安卓 WebView 会拿残留的 <source> 触发原生 HLS
            // 加载（hls.js detach 时的 media.load()），与下一轮
            // hls.js 的 MediaSource 加载来回切换，拖垮媒体管线。
            const clearNativeSource = () => {
              Array.from(video.getElementsByTagName('source')).forEach(
                (s) => s.remove()
              );
              video.removeAttribute('src');
            };
            // 销毁改异步：同步 destroy() 发生在 hls.js 事件分发
            // 之中，紧接着的 detach 会与 ArtPlayer 的重连抢 video；
            // 挪到 setTimeout(0) 让当前事件分发先完成。销毁后立
            // 刻清掉 video.hls 引用，避免后续误操作已销毁的实例。
            // （hls.js detach 时只在 video.src 仍是本实例的 blob
            // 地址时才清理，换了新 Hls 后旧实例的销毁不会误清。）
            const destroyHlsAsync = () => {
              setTimeout(() => hls.destroy(), 0);
              (video as any).hls = undefined;
              clearNativeSource();
            };

            hls.on(Hls.Events.ERROR, function (event: any, data: any) {
              console.error('HLS Error:', event, data);
              if (data.fatal) {
                switch (data.type) {
                  case Hls.ErrorTypes.NETWORK_ERROR: {
                    // manifest / level 加载失败：一律快速失败，不再重试。
                    // 源站 CDN 会按地区屏蔽（403）或直接超时 / 被重置
                    // （没有 HTTP 状态码），任何一种重试都是徒劳：
                    // 反复 startLoad() 只会让播放器在死源上空转重试，
                    // 最终拖垮渲染器（已实测：用户清掉全部数据重开
                    // 仍崩页）。只有分片 / 密钥这种播出中途的瞬时
                    // 错误才值得重试，且次数收紧。失败后 ArtPlayer
                    // 显示加载失败，不崩页。
                    const details: string = data?.details || '';
                    const isFragError =
                      details === 'fragLoadError' ||
                      details === 'fragLoadTimeout' ||
                      details === 'keyLoadError' ||
                      details === 'keyLoadTimeout';
                    const isManifestError =
                      details === 'manifestLoadError' ||
                      details === 'levelLoadError' ||
                      details === 'manifestLoadTimeout' ||
                      details === 'levelLoadTimeout' ||
                      details === 'levelSwitchError' ||
                      (isFragError && !hasLoadedFragRef.current);
                    if (isManifestError) {
                      const code = data?.response?.code;
                      console.log(
                        '视频源不可用（' +
                          details +
                          (code ? ' HTTP ' + code : '') +
                          '），停止重试'
                      );
                      if (manifestFailRef.current.url === url) {
                        manifestFailRef.current.count += 1;
                      } else {
                        manifestFailRef.current = { url, count: 1 };
                      }
                      destroyHlsAsync();
                      break;
                    }
                    const retries = (hls as any).moontvRetries || 0;
                    if (retries < 2) {
                      (hls as any).moontvRetries = retries + 1;
                      console.log('网络错误，尝试恢复...');
                      hls.startLoad();
                    } else {
                      console.log('网络错误，重试次数过多，停止恢复');
                      destroyHlsAsync();
                    }
                    break;
                  }
                  case Hls.ErrorTypes.MEDIA_ERROR:
                    console.log('媒体错误，尝试恢复...');
                    hls.recoverMediaError();
                    break;
                  default:
                    console.log('无法恢复的错误');
                    destroyHlsAsync();
                    break;
                }
              }
            });
          },
        },
        icons: {
          loading:
            '<img src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1MCIgaGVpZ2h0PSI1MCIgdmlld0JveD0iMCAwIDUwIDUwIj48cGF0aCBkPSJNMjUuMjUxIDYuNDYxYy0xMC4zMTggMC0xOC42ODMgOC4zNjUtMTguNjgzIDE4LjY4M2g0LjA2OGMwLTguMDcgNi41NDUtMTQuNjE1IDE0LjYxNS0xNC42MTVWNi40NjF6IiBmaWxsPSIjMDA5Njg4Ij48YW5pbWF0ZVRyYW5zZm9ybSBhdHRyaWJ1dGVOYW1lPSJ0cmFuc2Zvcm0iIGF0dHJpYnV0ZVR5cGU9IlhNTCIgZHVyPSIxcyIgZnJvbT0iMCAyNSAyNSIgcmVwZWF0Q291bnQ9ImluZGVmaW5pdGUiIHRvPSIzNjAgMjUgMjUiIHR5cGU9InJvdGF0ZSIvPjwvcGF0aD48L3N2Zz4=">',
        },
        settings: [
          {
            name: 'block-ad',
            html: t('playerBlockAd'),
            icon: '<text x="50%" y="50%" font-size="20" font-weight="bold" text-anchor="middle" dominant-baseline="middle" fill="#ffffff">AD</text>',
            tooltip: blockAdEnabled ? t('playerEnabled') : t('playerDisabled'),
            onClick() {
              const newVal = !blockAdEnabled;
              try {
                localStorage.setItem('enable_blockad', String(newVal));
                if (artPlayerRef.current) {
                  resumeTimeRef.current = artPlayerRef.current.currentTime;
                  // 先清 <source> 再拆（见 effect 顶部的 teardownHls 说明）
                  teardownHls(artPlayerRef.current.video);
                  artPlayerRef.current.destroy();
                  artPlayerRef.current = null;
                }
                setBlockAdEnabled(newVal);
              } catch (_) {
                // ignore
              }
              return newVal ? t('playerNowEnabled') : t('playerNowDisabled');
            },
          },
          {
            name: '跳过片头片尾',
            html: t('playerSkipIntroOutro'),
            switch: skipConfigRef.current.enable,
            onSwitch: function (item) {
              const newConfig = {
                ...skipConfigRef.current,
                enable: !item.switch,
              };
              handleSkipConfigChange(newConfig);
              return !item.switch;
            },
          },
          {
            name: 'delete-skip-config',
            html: t('playerDeleteSkipConfig'),
            onClick: function () {
              handleSkipConfigChange({
                enable: false,
                intro_time: 0,
                outro_time: 0,
              });
              return '';
            },
          },
          {
            name: '设置片头',
            html: t('playerSetIntro'),
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="5" cy="12" r="2" fill="#ffffff"/><path d="M9 12L17 12" stroke="#ffffff" stroke-width="2"/><path d="M17 6L17 18" stroke="#ffffff" stroke-width="2"/></svg>',
            tooltip:
              skipConfigRef.current.intro_time === 0
                ? t('playerSetIntroTime')
                : `${formatTime(skipConfigRef.current.intro_time)}`,
            onClick: function () {
              const currentTime = artPlayerRef.current?.currentTime || 0;
              if (currentTime > 0) {
                const newConfig = {
                  ...skipConfigRef.current,
                  intro_time: currentTime,
                };
                handleSkipConfigChange(newConfig);
                return `${formatTime(currentTime)}`;
              }
            },
          },
          {
            name: '设置片尾',
            html: t('playerSetOutro'),
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M7 6L7 18" stroke="#ffffff" stroke-width="2"/><path d="M7 12L15 12" stroke="#ffffff" stroke-width="2"/><circle cx="19" cy="12" r="2" fill="#ffffff"/></svg>',
            tooltip:
              skipConfigRef.current.outro_time >= 0
                ? t('playerSetOutroTime')
                : `-${formatTime(-skipConfigRef.current.outro_time)}`,
            onClick: function () {
              const outroTime =
                -( 
                  artPlayerRef.current?.duration -
                  artPlayerRef.current?.currentTime
                ) || 0;
              if (outroTime < 0) {
                const newConfig = {
                  ...skipConfigRef.current,
                  outro_time: outroTime,
                };
                handleSkipConfigChange(newConfig);
                return `-${formatTime(-outroTime)}`;
              }
            },
          },
        ],
        // 控制栏配置
        controls: [
          {
            position: 'left',
            index: 13,
            html: '<i class="art-icon flex"><svg width="22" height="22" viewBox="0 0 22 22" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" fill="currentColor"/></svg></i>',
            tooltip: t('playerNextEpisode'),
            mounted: (el: HTMLElement) => {
              nextEpisodeControlElRef.current = el;
              syncPlayerControlTooltips();
            },
            click: function () {
              handleNextEpisode();
            },
          },
          {
            position: 'left',
            index: 14,
            html: '<i class="art-icon flex"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 16.1A5 5 0 0 1 5.9 20M2 12.05A9 9 0 0 1 9.95 20M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="2" cy="20" r="1" fill="currentColor"/></svg></i>',
            tooltip: t('cast'),
            mounted: (el: HTMLElement) => {
              castControlElRef.current = el;
              syncPlayerControlTooltips();
            },
            click: function () {
              handleCast();
            },
          },
          {
            position: 'left',
            index: 15,
            html: '<i class="art-icon flex"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></i>',
            tooltip: t('downloadVideo'),
            mounted: (el: HTMLElement) => {
              downloadControlElRef.current = el;
              syncPlayerControlTooltips();
            },
            click: function () {
              handleDownload();
            },
          },
          {
            position: 'left',
            index: 16,
            html: BG_PLAY_ICON_OFF,
            tooltip: t('backgroundPlayOff'),
            mounted: (el: HTMLElement) => {
              bgPlayControlElRef.current = el;
              syncBgPlayControl();
            },
            click: function () {
              toggleBackgroundPlay();
            },
          },
          {
            position: 'left',
            index: 17,
            html: SLEEP_TIMER_ICON,
            tooltip: t('sleepTimer'),
            mounted: (el: HTMLElement) => {
              sleepControlElRef.current = el;
              syncSleepControl();
            },
            click: function () {
              setSleepTimerOpen(true);
            },
          },
          {
            position: 'left',
            index: 18,
            html: PIP_ICON_OFF,
            tooltip: t('pip'),
            mounted: (el: HTMLElement) => {
              pipControlElRef.current = el;
              syncPipControl();
            },
            click: function () {
              togglePip();
            },
          },
        ],
      });

      // 监听播放器事件
      artPlayerRef.current.on('ready', () => {
        setError(null);
      });

      artPlayerRef.current.on('video:volumechange', () => {
        lastVolumeRef.current = artPlayerRef.current.volume;
      });
      artPlayerRef.current.on('video:ratechange', () => {
        lastPlaybackRateRef.current = artPlayerRef.current.playbackRate;
      });

      // 画中画状态变化（进/出悬浮窗，包括点悬浮窗自带的关闭按钮）：
      // 同步按钮图标与 tooltip。ArtPlayer 自己在 video 的
      // enterpictureinpicture / leavepictureinpicture 上转发出 pip 事件，
      // 所以直接调 video.requestPictureInPicture() 也会触发这里。
      artPlayerRef.current.on('pip', (active: boolean) => {
        pipActiveRef.current = !!active;
        setPipActive(!!active);
      });

      // 监听视频可播放事件，这时恢复播放进度更可靠
      artPlayerRef.current.on('video:canplay', () => {
        // 若存在需要恢复的播放进度，则跳转
        if (resumeTimeRef.current && resumeTimeRef.current > 0) {
          try {
            const duration = artPlayerRef.current.duration || 0;
            let target = resumeTimeRef.current;
            if (duration && target >= duration - 2) {
              target = Math.max(0, duration - 5);
            }
            artPlayerRef.current.currentTime = target;
            console.log('成功恢复播放进度到:', resumeTimeRef.current);
          } catch (err) {
            console.warn('恢复播放进度失败:', err);
          }
        }
        resumeTimeRef.current = null;

        setTimeout(() => {
          // 播放器可能已在 canplay 与本回调之间被销毁（切集/切源），
          // 先取引用并判空，避免对已销毁的播放器解引用抛错。
          const player = artPlayerRef.current;
          if (!player) return;
          if (
            Math.abs(player.volume - lastVolumeRef.current) > 0.01
          ) {
            player.volume = lastVolumeRef.current;
          }
          if (
            Math.abs(
              player.playbackRate - lastPlaybackRateRef.current
            ) > 0.01 &&
            isWebkit
          ) {
            player.playbackRate = lastPlaybackRateRef.current;
          }
          player.notice.show = '';
        }, 0);

        // 隐藏换源加载状态
        setIsVideoLoading(false);

        // 睡眠定时已到：切集后新一集不要自动播起来，立刻暂停
        if (sleepTimerFiredRef.current) {
          try {
            artPlayerRef.current.pause();
          } catch {
            /* ignore */
          }
        } else if (
          backgroundPlayRef.current &&
          artPlayerRef.current.paused &&
          !bgAutoPlayTriedRef.current
        ) {
          // 后台播放时切集：新播放器 autoplay 理论上会自动播，但页面
          // 隐藏时浏览器可能拦下自动播放；这里再显式 play 一次，
          // 失败就记下来，回到前台时重试（见 visibilitychange）。
          // 每集只试一次：canplay 在 HLS 缓冲波动时会反复触发，
          // 无兜底会导致同一集被反复调 play()。
          bgAutoPlayTriedRef.current = true;
          try {
            const p = artPlayerRef.current.play() as unknown;
            if (p && typeof (p as Promise<void>).catch === 'function') {
              (p as Promise<void>).catch(() => {
                autoPlayBlockedRef.current = true;
              });
            }
          } catch {
            /* ignore */
          }
        }
      });

      // 监听视频时间更新事件，实现跳过片头片尾
      artPlayerRef.current.on('video:timeupdate', () => {
        if (!skipConfigRef.current.enable) return;

        const currentTime = artPlayerRef.current.currentTime || 0;
        const duration = artPlayerRef.current.duration || 0;
        const now = Date.now();

        // 限制跳过检查频率为1.5秒一次
        if (now - lastSkipCheckRef.current < 1500) return;
        lastSkipCheckRef.current = now;

        // 跳过片头
        if (
          skipConfigRef.current.intro_time > 0 &&
          currentTime < skipConfigRef.current.intro_time
        ) {
          artPlayerRef.current.currentTime = skipConfigRef.current.intro_time;
          artPlayerRef.current.notice.show = t('playerSkippedIntro').replace(
            '{time}',
            formatTime(skipConfigRef.current.intro_time)
          );
        }

        // 跳过片尾
        if (
          skipConfigRef.current.outro_time < 0 &&
          duration > 0 &&
          currentTime >
            artPlayerRef.current.duration + skipConfigRef.current.outro_time
        ) {
          if (
            currentEpisodeIndexRef.current <
            (detailRef.current?.episodes?.length || 1) - 1
          ) {
            handleNextEpisode();
          } else {
            artPlayerRef.current.pause();
          }
          artPlayerRef.current.notice.show = t('playerSkippedOutro').replace(
            '{time}',
            formatTime(skipConfigRef.current.outro_time)
          );
        }
      });

      artPlayerRef.current.on('error', (err: any) => {
        console.error('播放器错误:', err);
        if (artPlayerRef.current.currentTime > 0) {
          return;
        }
      });

      // 监听视频播放结束事件，自动播放下一集（连续播放）
      artPlayerRef.current.on('video:ended', () => {
        const d = detailRef.current;
        const idx = currentEpisodeIndexRef.current;
        if (d && d.episodes && idx < d.episodes.length - 1) {
          // 后台播放开启时：页面隐藏后 setTimeout 会被浏览器节流
          // （最慢 1 分钟才跑一次），播完切集不能等它。ended 事件
          // 本身不受节流影响，直接同步切集，立刻接下一集。
          if (backgroundPlayRef.current) {
            setCurrentEpisodeIndex(idx + 1);
          } else {
            setTimeout(() => {
              setCurrentEpisodeIndex(idx + 1);
            }, 1000);
          }
        }
        // 已经是最后一集：没有下一集，正常停下，不做特殊处理
      });

      artPlayerRef.current.on('video:timeupdate', () => {
        const now = Date.now();
        let interval = 5000;
        if (process.env.NEXT_PUBLIC_STORAGE_TYPE === 'd1') {
          interval = 10000;
        }
        if (process.env.NEXT_PUBLIC_STORAGE_TYPE === 'upstash') {
          interval = 20000;
        }
        if (now - lastSaveTimeRef.current > interval) {
          saveCurrentPlayProgress();
          lastSaveTimeRef.current = now;
        }
      });

      artPlayerRef.current.on('play', () => {
        // 同步 Media Session 播放状态（锁屏显示“正在播放”）
        try {
          if (backgroundPlayRef.current && 'mediaSession' in navigator) {
            navigator.mediaSession.playbackState = 'playing';
          }
        } catch {
          /* ignore */
        }
      });

      artPlayerRef.current.on('pause', () => {
        saveCurrentPlayProgress();
        // 同步 Media Session 播放状态（锁屏显示“已暂停”）
        try {
          if (backgroundPlayRef.current && 'mediaSession' in navigator) {
            navigator.mediaSession.playbackState = 'paused';
          }
        } catch {
          /* ignore */
        }
      });

      // 对照测试证明：这里必须调 ensureVideoSource。删掉它之后
      // 云端 4/4 崩页（1fdbd191），旧版 0/4 崩——首播没有
      // <source> 时播放器创建即崩。customType 内部在
      // video.hls = hls 之后也会调一次（那时守卫生效不重复加）。
      ensureVideoSource(artPlayerRef.current.video, playbackUrl);
    } catch (err) {
      console.error('创建播放器失败:', err);
      if (!cancelled) setError(t('playerCreateFailed'));
    }
    };

    initPlayer().catch((err) => {
      // switch 路径等 try/catch 之外的意外错误：同样走报错页，
      // 不让未处理的 rejection 悬在外面。
      console.error('初始化播放器失败:', err);
      if (!cancelled) setError(t('playerCreateFailed'));
    });
    return () => {
      cancelled = true;
    };
  }, [Artplayer, Hls, videoUrl, loading, blockAdEnabled]);

  // 当组件卸载时清理定时器
  useEffect(() => {
    return () => {
      if (saveIntervalRef.current) {
        clearInterval(saveIntervalRef.current);
      }
    };
  }, []);

  if (loading) {
    return (
      <PageLayout activePath='/play'>
        <div className='flex items-center justify-center min-h-screen bg-transparent'>
          <div className='text-center max-w-md mx-auto px-6'>
            {/* 动画影院图标 */}
            <div className='relative mb-8'>
              <div className='relative mx-auto w-24 h-24 bg-gradient-to-r from-green-500 to-emerald-600 rounded-2xl shadow-2xl flex items-center justify-center transform hover:scale-105 transition-transform duration-300'>
                <div className='text-white text-4xl'>
                  {loadingStage === 'searching' && '🔍'}
                  {loadingStage === 'preferring' && '⚡'}
                  {loadingStage === 'fetching' && '🎬'}
                  {loadingStage === 'ready' && '✨'}
                </div>
                {/* 旋转光环 */}
                <div className='absolute -inset-2 bg-gradient-to-r from-green-500 to-emerald-600 rounded-2xl opacity-20 animate-spin'></div>
              </div>

              {/* 浮动粒子效果 */}
              <div className='absolute top-0 left-0 w-full h-full pointer-events-none'>
                <div className='absolute top-2 left-2 w-2 h-2 bg-green-400 rounded-full animate-bounce'></div>
                <div
                  className='absolute top-4 right-4 w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce'
                  style={{ animationDelay: '0.5s' }}
                ></div>
                <div
                  className='absolute bottom-3 left-6 w-1 h-1 bg-lime-400 rounded-full animate-bounce'
                  style={{ animationDelay: '1s' }}
                ></div>
              </div>
            </div>

            {/* 进度指示器 */}
            <div className='mb-6 w-80 mx-auto'>
              <div className='flex justify-center space-x-2 mb-4'>
                <div
                  className={`w-3 h-3 rounded-full transition-all duration-500 ${ 
                    loadingStage === 'searching' || loadingStage === 'fetching'
                      ? 'bg-green-500 scale-125'
                      : loadingStage === 'preferring' ||
                        loadingStage === 'ready'
                      ? 'bg-green-500'
                      : 'bg-gray-300'
                  }`}
                ></div>
                <div
                  className={`w-3 h-3 rounded-full transition-all duration-500 ${ 
                    loadingStage === 'preferring'
                      ? 'bg-green-500 scale-125'
                      : loadingStage === 'ready'
                      ? 'bg-green-500'
                      : 'bg-gray-300'
                  }`}
                ></div>
                <div
                  className={`w-3 h-3 rounded-full transition-all duration-500 ${ 
                    loadingStage === 'ready'
                      ? 'bg-green-500 scale-125'
                      : 'bg-gray-300'
                  }`}
                ></div>
              </div>

              {/* 进度条 */}
              <div className='w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 overflow-hidden'>
                <div
                  className='h-full bg-gradient-to-r from-green-500 to-emerald-600 rounded-full transition-all duration-1000 ease-out'
                  style={{
                    width:
                      loadingStage === 'searching' ||
                      loadingStage === 'fetching'
                        ? '33%'
                        : loadingStage === 'preferring'
                        ? '66%'
                        : '100%',
                  }}
                ></div>
              </div>
            </div>

            {/* 加载消息 */}
            <div className='space-y-2'>
              <p className='text-xl font-semibold text-gray-800 dark:text-gray-200 animate-pulse'>
                {loadingMessage}
              </p>
            </div>
          </div>
        </div>
      </PageLayout>
    );
  }

  if (error) {
    return (
      <PageLayout activePath='/play'>
        <div className='flex items-center justify-center min-h-screen bg-transparent'>
          <div className='text-center max-w-md mx-auto px-6'>
            {/* 错误图标 */}
            <div className='relative mb-8'>
              <div className='relative mx-auto w-24 h-24 bg-gradient-to-r from-red-500 to-orange-500 rounded-2xl shadow-2xl flex items-center justify-center transform hover:scale-105 transition-transform duration-300'>
                <div className='text-white text-4xl'>😵</div>
                {/* 脉冲效果 */}
                <div className='absolute -inset-2 bg-gradient-to-r from-red-500 to-orange-500 rounded-2xl opacity-20 animate-pulse'></div>
              </div>

              {/* 浮动错误粒子 */}
              <div className='absolute top-0 left-0 w-full h-full pointer-events-none'>
                <div className='absolute top-2 left-2 w-2 h-2 bg-red-400 rounded-full animate-bounce'></div>
                <div
                  className='absolute top-4 right-4 w-1.5 h-1.5 bg-orange-400 rounded-full animate-bounce'
                  style={{ animationDelay: '0.5s' }}
                ></div>
                <div
                  className='absolute bottom-3 left-6 w-1 h-1 bg-yellow-400 rounded-full animate-bounce'
                  style={{ animationDelay: '1s' }}
                ></div>
              </div>
            </div>

            {/* 错误信息 */}
            <div className='space-y-4 mb-8'>
              <h2 className='text-2xl font-bold text-gray-800 dark:text-gray-200'>
                {t('playerErrorTitle')}
              </h2>
              <div className='bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4'>
                <p className='text-red-600 dark:text-red-400 font-medium'>
                  {error}
                </p>
              </div>
              <p className='text-sm text-gray-500 dark:text-gray-400'>
                {t('playerErrorHint')}
              </p>
            </div>

            {/* 操作按钮 */}
            <div className='space-y-3'>
              <button
                onClick={() =>
                  videoTitle
                    ? router.push(`/search?q=${encodeURIComponent(videoTitle)}`)
                    : router.back()
                }
                className='w-full px-6 py-3 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-xl font-medium hover:from-green-600 hover:to-emerald-700 transform hover:scale-105 transition-all duration-200 shadow-lg hover:shadow-xl'
              >
                {videoTitle ? t('playerBackToSearch') : t('playerBack')}
              </button>

              <button
                onClick={() => window.location.reload()}
                className='w-full px-6 py-3 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-xl font-medium hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors duration-200'
              >
                {t('playerRetry')}
              </button>
            </div>
          </div>
        </div>
      </PageLayout>
    );
  }

  // 投屏（DLNA 扫描 / AirPlay / Chromecast）
  const handleCast = () => {
    setCastOpen(true);
  };

  // 投屏目标地址（绝对地址，供电视/盒子拉流）
  const buildCastTarget = () => {
    // 注意：hls.js 播放时 video.currentSrc 是 blob: 地址（仅本机浏览器有效），
    // 推送给电视/投屏设备必须用原始 videoUrl，否则对方黑屏播不出。
    const rawSrc = artPlayerRef.current?.video?.currentSrc as
      | string
      | undefined;
    const currentUrl =
      (rawSrc && /^https?:/i.test(rawSrc) ? rawSrc : '') || videoUrl;
    if (!currentUrl) return null;
    // 投屏走本站代理地址：直推原始源地址时，电视常因防盗链 Referer、
    // http 混合内容或相对分片地址播不出；代理已做分片重写与同源化
    const proxied = getLiveCastProxyUrl(currentUrl);
    return {
      url: toAbsoluteUrl(proxied),
      title: `${videoTitle || t('playerVideo')}_${t('episodeLabel').replace(
        '{n}',
        String(currentEpisodeIndex + 1)
      )}`,
      kind: isM3u8Url(currentUrl) ? 'm3u8' : 'ts',
    };
  };

  // 下载当前视频
  const handleDownload = async () => {
    // 注意：hls.js 播放时会把 video.currentSrc 换成 blob: 地址（MediaSource，不可下载），
    // 此时必须用原始的 videoUrl，否则会误走到直接下载导致"网络问题"失败。
    const rawSrc = artPlayerRef.current?.video?.currentSrc as
      | string
      | undefined;
    const currentUrl =
      (rawSrc && /^https?:/i.test(rawSrc) ? rawSrc : '') || videoUrl;
    if (!currentUrl) {
      setError(t('playerNoDownloadUrl'));
      return;
    }
    const title = `${videoTitle || t('playerVideo')}_${t(
      'episodeLabel'
    ).replace('{n}', String(currentEpisodeIndex + 1))}`;
    setDownloadDone(null);
    setDownloadShareMsg(null);

    // 视频源已失效（403/404）时不要只显示一个干巴巴的 HTTP 状态码：
    // 明说源死了，并指引用户点「换源」。
    const mapDownloadError = (err: unknown): string => {
      const msg = err instanceof Error ? err.message : t('playerDownloadFailed');
      return /已失效|HTTP 403|HTTP 404/i.test(msg)
        ? t('downloadSourceDead')
        : msg;
    };

    if (downloading) return;
    setDownloading(true);
    setDownloadTip(t('playerDownloading'));
    try {
      const saved = isM3u8Url(currentUrl)
        ? await downloadM3u8(currentUrl, title, (done, total) => {
            setDownloadTip(
              t('playerDownloadingProgress')
                .replace('{done}', String(done))
                .replace('{total}', String(total))
            );
          })
        : await downloadDirect(currentUrl, title);
      setDownloadTip(null);
      // App 内下载完成：显示已保存的文件名 + 分享/保存入口；
      // 网页端走浏览器下载（saved 为 null），不显示。
      if (saved) setDownloadDone(saved);
    } catch (err) {
      setDownloadTip(null);
      setError(mapDownloadError(err));
    } finally {
      setDownloading(false);
    }
  };

  // 把已下载的文件交给系统分享面板（可存到手机“下载/文件”）。
  // Share 插件未注册时（旧版 APK，还没重编）分享不可用，
  // 就把确切保存路径展示出来，不让用户干等。
  const handleShareDownload = async () => {
    if (!downloadDone) return;
    const result = await shareSavedFile(downloadDone);
    if (result === 'shared') {
      setDownloadShareMsg(null);
      setDownloadDone(null);
    } else {
      setDownloadShareMsg(`${t('downloadSavedPath')} ${downloadDone.uri}`);
    }
  };

  // ---------------------------------------------------------------------------
  // 后台播放 + 定时关闭
  // ---------------------------------------------------------------------------
  // 剩余时间格式化：分:秒（例 24:59）
  const formatSleepRemaining = (ms: number) => {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  // 刷新后台播放控制按钮的图标 / tooltip（ArtPlayer 的 tooltip 就是
  // 元素的 aria-label，改它就能改悬停提示）
  const syncBgPlayControl = () => {
    const el = bgPlayControlElRef.current;
    if (!el) return;
    const on = backgroundPlayRef.current;
    el.innerHTML = on ? BG_PLAY_ICON_ON : BG_PLAY_ICON_OFF;
    el.setAttribute(
      'aria-label',
      on ? t('backgroundPlayOn') : t('backgroundPlayOff'),
    );
  };

  // 刷新定时关闭控制按钮的 tooltip / 运行中小绿点
  const syncSleepControl = () => {
    const el = sleepControlElRef.current;
    if (!el) return;
    const remain = sleepRemainingMsRef.current;
    el.setAttribute(
      'aria-label',
      remain != null
        ? t('sleepTimerRunning').replace(
            '{time}',
            formatSleepRemaining(remain),
          )
        : t('sleepTimer'),
    );
    let dot = el.querySelector<HTMLElement>(':scope > .moontv-sleep-dot');
    if (remain != null) {
      if (!dot) {
        dot = document.createElement('span');
        dot.className = 'moontv-sleep-dot';
        dot.style.cssText =
          'position:absolute;top:6px;right:6px;width:7px;height:7px;border-radius:9999px;background:#22c55e;pointer-events:none;';
        el.appendChild(dot);
      }
    } else if (dot) {
      dot.remove();
    }
  };

  // 刷新画中画控制按钮的图标 / tooltip（ArtPlayer 的 tooltip 就是
  // 元素的 aria-label，改它就能改悬停提示）
  const syncPipControl = () => {
    const el = pipControlElRef.current;
    if (!el) return;
    const on = pipActiveRef.current;
    el.innerHTML = on ? PIP_ICON_ON : PIP_ICON_OFF;
    el.setAttribute('aria-label', on ? t('pipExit') : t('pip'));
  };

  // 刷新自定义控制栏按钮的 tooltip（下一集 / 投屏 / 下载 + 后台播放 / 定时关闭）。
  // ArtPlayer 的控制栏 tooltip 就是按钮元素的 aria-label（hint.css 用它渲染
  // 悬停提示），改 aria-label 立即生效，不动 video、不重建播放器。
  const syncPlayerControlTooltips = () => {
    nextEpisodeControlElRef.current?.setAttribute(
      'aria-label',
      t('playerNextEpisode')
    );
    castControlElRef.current?.setAttribute('aria-label', t('cast'));
    downloadControlElRef.current?.setAttribute(
      'aria-label',
      t('downloadVideo')
    );
    syncBgPlayControl();
    syncSleepControl();
    syncPipControl();
  };

  // 语言切换时实时刷新播放器全部自定义文案：控制栏 tooltip + 设置项。
  // 设置项用官方 setting.update（按 name 查找，只改 html/tooltip，不动开关
  // 状态与回调）；它只重建设置面板的 DOM，不碰 video，播放不中断、进度不丢。
  const syncPlayerTooltips = () => {
    const player = artPlayerRef.current;
    if (!player) return;
    // 切换 ArtPlayer 内置控件的语言字典（播放/暂停、音量、全屏等）。
    // 只换字典、不重建播放器；内置按钮的 tooltip 会在下次状态变化
    // （播放/暂停、全屏切换等）时用新语言重写。
    try {
      if (player.option) {
        player.option.lang = ARTPLAYER_LANG_MAP[language];
      }
      player.i18n?.init?.();
    } catch {
      /* ignore */
    }
    syncPlayerControlTooltips();
    try {
      if (player.setting?.find?.('block-ad')) {
        player.setting.update({
          name: 'block-ad',
          html: t('playerBlockAd'),
          tooltip: blockAdEnabledRef.current
            ? t('playerEnabled')
            : t('playerDisabled'),
        });
      }
      if (player.setting?.find?.('跳过片头片尾')) {
        player.setting.update({
          name: '跳过片头片尾',
          html: t('playerSkipIntroOutro'),
        });
      }
      if (player.setting?.find?.('delete-skip-config')) {
        player.setting.update({
          name: 'delete-skip-config',
          html: t('playerDeleteSkipConfig'),
        });
      }
      if (player.setting?.find?.('设置片头')) {
        player.setting.update({
          name: '设置片头',
          html: t('playerSetIntro'),
          tooltip:
            skipConfigRef.current.intro_time === 0
              ? t('playerSetIntroTime')
              : `${formatTime(skipConfigRef.current.intro_time)}`,
        });
      }
      if (player.setting?.find?.('设置片尾')) {
        player.setting.update({
          name: '设置片尾',
          html: t('playerSetOutro'),
          tooltip:
            skipConfigRef.current.outro_time >= 0
              ? t('playerSetOutroTime')
              : `-${formatTime(-skipConfigRef.current.outro_time)}`,
        });
      }
    } catch {
      /* 设置面板刷新失败不影响播放，忽略 */
    }
  };

  // 后台播放开关：直接同步 ref + localStorage + 控制栏按钮。
  // 注意：不要用 backgroundPlay 变化 useEffect 来做同步——那个 effect
  // 在挂载时也会执行一次，调 syncBgPlayControl 对 ArtPlayer 管理的
  // 按钮元素做第二次 innerHTML 写，会导致渲染器崩页。挂载时的初始
  // 图标同步由按钮的 mounted 回调负责，这里只处理用户点击。
  const toggleBackgroundPlay = () => {
    const next = !backgroundPlayRef.current;
    backgroundPlayRef.current = next;
    setBackgroundPlay(next);
    try {
      localStorage.setItem(BACKGROUND_PLAY_KEY, next ? 'true' : 'false');
    } catch {
      /* ignore */
    }
    syncBgPlayControl();
  };

  // 画中画开关：直接调当前 video 元素的 PiP 接口。
  // 已在画中画里就退出；不在就进入。失败时给看得懂的 toast 提示，
  // 不要静默失败，也不要用全屏 error（会把播放页换成报错屏）。
  const togglePip = async () => {
    const showTip = (msg: string) => {
      setPipTip(msg);
      window.setTimeout(() => setPipTip(null), 6000);
    };
    try {
      const video = artPlayerRef.current?.video as
        | HTMLVideoElement
        | null
        | undefined;
      if (!video) {
        showTip(t('pipNotSupported'));
        return;
      }
      // 已在画中画：退出
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return;
      }
      // 标准 PiP（Chrome / Edge / Android WebView）
      if (
        document.pictureInPictureEnabled &&
        typeof video.requestPictureInPicture === 'function'
      ) {
        // 先保证 video 允许 PiP（ArtPlayer 建播放器时也会清掉这个标志）
        try {
          (video as HTMLVideoElement).disablePictureInPicture = false;
        } catch {
          /* ignore */
        }
        await video.requestPictureInPicture();
        return;
      }
      // Safari（iOS/macOS）走 webkit 专属接口
      const webkitVideo = video as HTMLVideoElement & {
        webkitSupportsPresentationMode?: boolean;
        webkitSetPresentationMode?: (mode: string) => void;
        webkitPresentationMode?: string;
      };
      if (
        typeof webkitVideo.webkitSupportsPresentationMode === 'boolean' &&
        webkitVideo.webkitSupportsPresentationMode &&
        typeof webkitVideo.webkitSetPresentationMode === 'function'
      ) {
        webkitVideo.webkitSetPresentationMode('picture-in-picture');
        return;
      }
      showTip(t('pipNotSupported'));
    } catch (err) {
      // 常见失败：APK 的 Activity 没声明 supportsPictureInPicture、
      // 浏览器拦截、或 video 还没加载出画面。把原因打到控制台，
      // 给用户只显示看得懂的提示。
      console.warn('打开画中画失败:', err);
      showTip(t('pipFailed'));
    }
  };

  // 定时关闭：开始 / 取消
  const startSleepTimer = (minutes: number) => {
    const end = Date.now() + minutes * 60 * 1000;
    sleepTimerFiredRef.current = false;
    setSleepTimerEnd(end);
    try {
      localStorage.setItem(SLEEP_TIMER_KEY, String(end));
    } catch {
      /* ignore */
    }
    setSleepTimerOpen(false);
  };
  const cancelSleepTimer = () => {
    sleepTimerFiredRef.current = false;
    setSleepTimerEnd(null);
    setSleepRemainingMs(null);
    try {
      localStorage.removeItem(SLEEP_TIMER_KEY);
    } catch {
      /* ignore */
    }
  };

  // 剩余时间变化：同步控制栏按钮 tooltip / 小绿点
  useEffect(() => {
    sleepRemainingMsRef.current = sleepRemainingMs;
    syncSleepControl();
  }, [sleepRemainingMs]);

  useEffect(() => {
    pipActiveRef.current = pipActive;
    syncPipControl();
  }, [pipActive]);

  // 语言切换：实时刷新播放器控制栏 tooltip 与设置项文案。
  // 只改文案（aria-label / 设置面板 DOM），不重建播放器、不碰 video，
  // 正在播的视频不会重新加载、不会中断、播放进度不受影响。
  // （播放器创建时 tooltip 已用当前语言写好，这里只处理创建后的切换。）
  useEffect(() => {
    syncPlayerTooltips();
  }, [language]);

  // Media Session：后台播放开启时，把当前剧集交给系统媒体中心
  // （锁屏 / 通知栏 / 蓝牙耳机都能看到标题、海报和播放控制）
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    if (!backgroundPlay) {
      try {
        ms.metadata = null;
      } catch {
        /* ignore */
      }
      try {
        ms.playbackState = 'none';
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      const title =
        totalEpisodes > 1
          ? `${videoTitle || detail?.title || 'MoonTV'} - ${t(
              'episodeLabel'
            ).replace('{n}', String(currentEpisodeIndex + 1))}`
          : videoTitle || detail?.title || 'MoonTV';
      const poster = videoCover || detail?.poster || '';
      ms.metadata = new MediaMetadata({
        title,
        artist: 'MoonTV',
        artwork: poster
          ? [
              {
                src: processImageUrl(poster),
                sizes: '512x512',
                type: 'image/jpeg',
              },
            ]
          : [],
      });
    } catch {
      /* ignore */
    }
    try {
      ms.playbackState =
        artPlayerRef.current && !artPlayerRef.current.paused
          ? 'playing'
          : 'paused';
    } catch {
      /* ignore */
    }
  }, [
    backgroundPlay,
    videoTitle,
    detail,
    currentEpisodeIndex,
    totalEpisodes,
    videoCover,
  ]);

  // Media Session 操作：锁屏 / 耳机上的播放、暂停、上一集、下一集。
  // 不支持的浏览器（没有 mediaSession 或不支持某个操作）静默跳过。
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    if (!backgroundPlay) return;
    const ms = navigator.mediaSession;
    const setHandler = (action: MediaSessionAction, handler: () => void) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        /* ignore */
      }
    };
    setHandler('play', () => {
      artPlayerRef.current?.play();
    });
    setHandler('pause', () => {
      artPlayerRef.current?.pause();
    });
    setHandler('nexttrack', () => {
      handleNextEpisode();
    });
    setHandler('previoustrack', () => {
      handlePreviousEpisode();
    });
    return () => {
      (
        ['play', 'pause', 'nexttrack', 'previoustrack'] as MediaSessionAction[]
      ).forEach((action) => {
        try {
          ms.setActionHandler(action, null);
        } catch {
          /* ignore */
        }
      });
    };
  }, [backgroundPlay]);

  // 定时关闭：1 秒轮询墙钟时间（setTimeout 在后台会被节流到 1 分钟，
  // 只靠它到时可能拖很久；interval + Date.now() 对比才可靠）
  useEffect(() => {
    if (!sleepTimerEnd) {
      setSleepRemainingMs(null);
      return;
    }
    const tick = () => {
      const remain = sleepTimerEnd - Date.now();
      if (remain <= 0) {
        setSleepTimerEnd(null);
        setSleepRemainingMs(null);
        try {
          localStorage.removeItem(SLEEP_TIMER_KEY);
        } catch {
          /* ignore */
        }
        // 记下来：万一正好在切集，新播的集也要立刻暂停
        sleepTimerFiredRef.current = true;
        try {
          artPlayerRef.current?.pause();
        } catch {
          /* ignore */
        }
        setSleepTimerTip(t('sleepTimerDone'));
        window.setTimeout(() => setSleepTimerTip(null), 6000);
        return;
      }
      setSleepRemainingMs(remain);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerEnd]);

  return (
    <PageLayout activePath='/play'>
      <div className='flex flex-col gap-3 py-4 px-5 lg:px-[3rem] 2xl:px-20'>
        {/* 第一行：影片标题 */}
        <div className='py-1'>
          <h1 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
            {videoTitle || t('playerUntitled')}
            {totalEpisodes > 1 && (
              <span className='text-gray-500 dark:text-gray-400'>
                {` > ${t('episodeLabel').replace(
                  '{n}',
                  String(currentEpisodeIndex + 1)
                )}`}
              </span>
            )}
          </h1>
        </div>
        {/* 第二行：播放器和选集 */}
        <div className='space-y-2'>
          {/* 折叠控制 - 仅在 lg 及以上屏幕显示 */}
          <div className='hidden lg:flex justify-end'>
            <button
              onClick={() =>
                setIsEpisodeSelectorCollapsed(!isEpisodeSelectorCollapsed)
              }
              className='group relative flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-white/80 hover:bg-white dark:bg-gray-800/80 dark:hover:bg-gray-800 backdrop-blur-sm border border-gray-200/50 dark:border-gray-700/50 shadow-sm hover:shadow-md transition-all duration-200'
              title={
                isEpisodeSelectorCollapsed
                  ? t('playerShowEpisodes')
                  : t('playerHideEpisodes')
              }
            >
              <svg
                className={`w-3.5 h-3.5 text-gray-500 dark:text-gray-400 transition-transform duration-200 ${ 
                  isEpisodeSelectorCollapsed ? 'rotate-180' : 'rotate-0'
                }`}
                fill='none'
                stroke='currentColor'
                viewBox='0 0 24 24'
              >
                <path
                  strokeLinecap='round'
                  strokeLinejoin='round'
                  strokeWidth='2'
                  d='M9 5l7 7-7 7'
                />
              </svg>
              <span className='text-xs font-medium text-gray-600 dark:text-gray-300'>
                {isEpisodeSelectorCollapsed ? t('playerShow') : t('playerHide')}
              </span>

              {/* 精致的状态指示点 */}
              <div
                className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full transition-all duration-200 ${ 
                  isEpisodeSelectorCollapsed
                    ? 'bg-orange-400 animate-pulse'
                    : 'bg-green-400'
                }`}
              ></div>
            </button>
          </div>

          <div
            className={`play-grid grid gap-4 lg:h-[560px] xl:h-[720px] 2xl:h-[820px] transition-all duration-300 ease-in-out ${ 
              isEpisodeSelectorCollapsed
                ? 'grid-cols-1'
                : 'grid-cols-1 md:grid-cols-4'
            }`}
          >
            {/* 播放器 */}
            <div
              className={`play-player-frame liquid-glass h-full transition-all duration-300 ease-in-out rounded-xl ${ 
                isEpisodeSelectorCollapsed ? 'col-span-1' : 'md:col-span-3'
              }`}
            >
              <div className='play-player-wrap relative w-full aspect-video lg:aspect-auto lg:h-full'>
                <div
                  ref={artRef}
                  className='bg-black w-full h-full rounded-xl overflow-hidden shadow-lg'
                ></div>

                {/* 换源加载蒙层 */}
                {isVideoLoading && (
                  <div className='absolute inset-0 bg-black/85 backdrop-blur-sm rounded-xl flex items-center justify-center z-[500] transition-all duration-300'>
                    <div className='text-center max-w-md mx-auto px-6'>
                      {/* 动画影院图标 */}
                      <div className='relative mb-8'>
                        <div className='relative mx-auto w-24 h-24 bg-gradient-to-r from-green-500 to-emerald-600 rounded-2xl shadow-2xl flex items-center justify-center transform hover:scale-105 transition-transform duration-300'>
                          <div className='text-white text-4xl'>🎬</div>
                          {/* 旋转光环 */}
                          <div className='absolute -inset-2 bg-gradient-to-r from-green-500 to-emerald-600 rounded-2xl opacity-20 animate-spin'></div>
                        </div>

                        {/* 浮动粒子效果 */}
                        <div className='absolute top-0 left-0 w-full h-full pointer-events-none'>
                          <div className='absolute top-2 left-2 w-2 h-2 bg-green-400 rounded-full animate-bounce'></div>
                          <div
                            className='absolute top-4 right-4 w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce'
                            style={{ animationDelay: '0.5s' }}
                          ></div>
                          <div
                            className='absolute bottom-3 left-6 w-1 h-1 bg-lime-400 rounded-full animate-bounce'
                            style={{ animationDelay: '1s' }}
                          ></div>
                        </div>
                      </div>

                      {/* 换源消息 */}
                      <div className='space-y-2'>
                        <p className='text-xl font-semibold text-white animate-pulse'>
                          {videoLoadingStage === 'sourceChanging'
                            ? t('playerSwitchingSource')
                            : t('playerVideoLoading')}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 选集和换源 - 在移动端始终显示，在 lg 及以上可折叠 */}
            <div
              className={`play-episodes-wrap h-[320px] lg:h-full md:overflow-hidden transition-all duration-300 ease-in-out ${ 
                isEpisodeSelectorCollapsed
                  ? 'md:col-span-1 lg:hidden lg:opacity-0 lg:scale-95'
                  : 'md:col-span-1 lg:opacity-100 lg:scale-100'
              }`}
            >
              <EpisodeSelector
                totalEpisodes={totalEpisodes}
                value={currentEpisodeIndex + 1}
                onChange={handleEpisodeChange}
                onSourceChange={handleSourceChange}
                currentSource={currentSource}
                currentId={currentId}
                videoTitle={searchTitle || videoTitle}
                availableSources={availableSources}
                sourceSearchLoading={sourceSearchLoading}
                sourceSearchError={sourceSearchError}
                precomputedVideoInfo={precomputedVideoInfo}
              />
            </div>
          </div>
        </div>

        {/* 详情展示 */}
        <div className='grid grid-cols-1 lg:grid-cols-4 gap-4'>
          {/* 文字区 */}
          <div className='lg:col-span-3'>
            <div className='play-detail-card liquid-glass liquid-glass-card p-6 flex flex-col min-h-0'>
              {/* 标题 */}
              <h1 className='text-xl sm:text-2xl lg:text-3xl font-bold mb-2 tracking-wide flex items-center flex-shrink-0 text-left w-full min-w-0'>
                {displayTitle || t('playerUntitled')}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleFavorite();
                  }}
                  className='ml-3 flex-shrink-0 hover:opacity-80 transition-opacity'
                >
                  <FavoriteIcon filled={favorited} />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowAIChat(true);
                  }}
                  className='ml-2 flex-shrink-0 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 dark:bg-purple-500/20 dark:hover:bg-purple-500/30 p-2 text-purple-500 transition-colors'
                  title={t('aiAsk')}
                >
                  <Bot className='w-5 h-5' />
                </button>
              </h1>

              {/* 关键信息行 */}
              <div className='flex flex-wrap items-center gap-3 text-base mb-4 opacity-80 flex-shrink-0'>
                {detail?.class && (
                  <span className='text-green-600 font-semibold'>
                    {detail.class}
                  </span>
                )}
                {(detail?.year || videoYear) && (
                  <span>{detail?.year || videoYear}</span>
                )}
                {detail?.source_name && (
                  <span className='border border-gray-500/60 px-2 py-[1px] rounded'>
                    {detail.source_name}
                  </span>
                )}
                {detail?.type_name && <span>{detail.type_name}</span>}
              </div>
              {/* 剧情简介 */}
              {displayDesc && (
                <div
                  className='mt-0 text-base leading-relaxed opacity-90 overflow-y-auto pr-2 flex-1 min-h-0 scrollbar-hide'
                  style={{ whiteSpace: 'pre-line' }}
                >
                  {displayDesc}
                </div>
              )}

              {/* AI评论 */}
              {(videoTitle || detail?.title) && (
                <div className='mt-8 pt-6 border-t border-gray-200 dark:border-gray-800'>
                  <h2 className='text-lg font-bold text-gray-800 dark:text-gray-200 mb-4 flex items-center gap-2'>
                    <Bot className='w-5 h-5 text-blue-500' />
                    {t('aiComment')}
                  </h2>
                  <AIComments
                    movieName={videoTitle || detail?.title || ''}
                    movieInfo={detail?.year ? String(detail.year) : undefined}
                  />
                </div>
              )}
            </div>
          </div>

          {/* 封面展示 */}
          <div className='hidden lg:block lg:col-span-1 lg:order-first'>
            <div className='pl-0 py-4 pr-6'>
              <div className='video-card-poster bg-gray-300 dark:bg-gray-700 aspect-[2/3] flex items-center justify-center rounded-xl overflow-hidden'>
                {videoCover ? (
                  <img
                    src={processImageUrl(videoCover)}
                    alt={displayTitle}
                    className='w-full h-full object-cover'
                  />
                ) : (
                  <span className='text-gray-600 dark:text-gray-400'>
                    {t('playerCoverImage')}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* AI问片面板 */}
        <AIChatPanel
          isOpen={showAIChat}
          onClose={() => setShowAIChat(false)}
          context={{
            title: videoTitle || detail?.title,
            year: detail?.year ? String(detail.year) : undefined,
            desc: detail?.desc,
            source_name: detail?.source_name,
          }}
        />

        {/* 下载提示 */}
        {downloadTip && (
          <div className='moontv-toast fixed left-1/2 -translate-x-1/2 z-[8000] flex items-center gap-2 rounded-full bg-gray-900/90 dark:bg-gray-700/90 text-white text-sm px-4 py-2 shadow-lg'>
            <Loader2 className='w-4 h-4 animate-spin' />
            {downloadTip}
          </div>
        )}

        {/* 定时关闭到时提示（toast，不用 error 全屏页） */}
        {sleepTimerTip && (
          <div className='moontv-toast fixed left-1/2 -translate-x-1/2 z-[8000] flex items-center gap-2 rounded-full bg-gray-900/90 dark:bg-gray-700/90 text-white text-sm px-4 py-2 shadow-lg'>
            {sleepTimerTip}
          </div>
        )}

        {/* 画中画提示（toast，不用 error 全屏页） */}
        {pipTip && (
          <div className='moontv-toast fixed left-1/2 -translate-x-1/2 z-[8000] flex items-center gap-2 rounded-full bg-gray-900/90 dark:bg-gray-700/90 text-white text-sm px-4 py-2 shadow-lg'>
            {pipTip}
          </div>
        )}

        {/* 下载完成：显示已保存的文件名 + 分享/保存入口 */}
        {downloadDone && (
          <div className='moontv-toast fixed left-1/2 -translate-x-1/2 z-[8000] flex flex-col gap-2 rounded-2xl bg-gray-900/95 dark:bg-gray-700/95 text-white text-sm px-4 py-3 shadow-lg w-[calc(100vw-2rem)] max-w-md'>
            <div className='flex items-center gap-2'>
              <Check className='w-4 h-4 text-green-400 flex-shrink-0' />
              <span className='font-medium flex-shrink-0'>
                {t('downloadSaved')}
              </span>
              <span className='truncate text-gray-300'>
                {downloadDone.filename}
              </span>
              <button
                onClick={() => {
                  setDownloadDone(null);
                  setDownloadShareMsg(null);
                }}
                className='ml-auto p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 flex-shrink-0'
                aria-label={t('cancel')}
              >
                <X className='w-4 h-4' />
              </button>
            </div>
            <button
              onClick={handleShareDownload}
              className='w-full flex items-center justify-center gap-2 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700 transition-colors'
            >
              <Share2 className='w-4 h-4' />
              {t('downloadShare')}
            </button>
            {downloadShareMsg && (
              <p className='text-xs text-gray-300 break-all'>
                {downloadShareMsg}
              </p>
            )}
          </div>
        )}
      </div>

      {/* 投屏弹窗 */}
      <CastModal
        open={castOpen}
        onClose={() => setCastOpen(false)}
        getVideo={() =>
          artPlayerRef.current?.video as HTMLVideoElement | undefined
        }
        buildCastTarget={buildCastTarget}
      />

      {/* 定时关闭弹窗 */}
      <SleepTimerModal
        open={sleepTimerOpen}
        onClose={() => setSleepTimerOpen(false)}
        remainingMs={sleepRemainingMs}
        onStart={startSleepTimer}
        onCancel={cancelSleepTimer}
      />
    </PageLayout>
  );
}

// FavoriteIcon 组件
const FavoriteIcon = ({ filled }: { filled: boolean }) => {
  if (filled) {
    return (
      <svg
        className='h-7 w-7'
        viewBox='0 0 24 24'
        xmlns='http://www.w3.org/2000/svg'
      >
        <path
          d='M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z'
          fill='#ef4444' /* Tailwind red-500 */
          stroke='#ef4444'
          strokeWidth='2'
          strokeLinecap='round'
          strokeLinejoin='round'
        />
      </svg>
    );
  }
  return (
    <Heart className='h-7 w-7 stroke-[1] text-gray-600 dark:text-gray-300' />
  );
};

export default function PlayPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <PlayPageClient />
    </Suspense>
  );
}