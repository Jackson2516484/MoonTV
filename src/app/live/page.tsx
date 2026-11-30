/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console */

'use client';

import {
  Download,
  Loader2,
  Plus,
  Radio,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import CastModal from '@/components/CastModal';
import {
  getLiveCastProxyUrl,
  getLivePlaybackCandidates,
  getLivePlaybackProxyUrl,
  getLiveRelayBase,
  getLiveRelayHlsUrl,
  isRelayHlsUrl,
  setLiveRelayBase,
  toAbsoluteUrl,
} from '@/lib/dlna';
import { startElementRecording, startLiveRecording } from '@/lib/download';
import {
  isM3u8Url,
  isUdpStreamUrl,
  LiveChannel,
  LiveSource,
  parseLiveContent,
} from '@/lib/live';

import PageLayout from '@/components/PageLayout';
import { useLanguage } from '@/contexts/LanguageContext';

// 动态导入浏览器专用库
let Artplayer: any = null;
let Hls: any = null;
let Mpegts: any = null;

declare global {
  interface HTMLVideoElement {
    hls?: any;
  }
}

const CUSTOM_SOURCES_KEY = 'moontv_live_custom_sources';
const CHANNEL_CACHE_KEY = 'moontv_live_channel_cache';

function loadCustomSources(): LiveSource[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SOURCES_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch (err) {
    return [];
  }
}

function saveCustomSources(sources: LiveSource[]) {
  localStorage.setItem(CUSTOM_SOURCES_KEY, JSON.stringify(sources));
}

function loadChannelCache(): Record<
  string,
  {
    channels: LiveChannel[];
    fetchedAt: number;
    programs?: Record<string, unknown>;
    tvgUrl?: string;
  }
> {
  try {
    const raw = localStorage.getItem(CHANNEL_CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch (err) {
    return {};
  }
}

function saveChannelCache(
  cache: Record<
    string,
    {
      channels: LiveChannel[];
      fetchedAt: number;
      programs?: Record<string, unknown>;
      tvgUrl?: string;
    }
  >,
) {
  localStorage.setItem(CHANNEL_CACHE_KEY, JSON.stringify(cache));
}

function LivePageClient() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();

  const artRef = useRef<HTMLDivElement | null>(null);
  const artPlayerRef = useRef<any>(null);
  const mpegtsRef = useRef<any>(null);
  // TS 直播看门狗与重连计数（按 频道#通道 记录）
  const tsWatchdogRef = useRef<number | null>(null);
  const tsRecoveryRef = useRef<Record<string, number>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 播放核心：单一 HLS 实例复用 + 预加载下一个频道（m3u8 用 HLS，ts/udp 用 mpegts）
  const mainHlsRef = useRef<any>(null);
  const preloadRef = useRef<{
    url: string;
    hls?: any;
    tsPlayer?: any;
    video: HTMLVideoElement;
  } | null>(null);
  const preloadTimerRef = useRef<number | null>(null);
  const stateRef = useRef({
    channels: [] as LiveChannel[],
    currentChannel: null as LiveChannel | null,
    currentSource: null as LiveSource | null,
    keyword: '',
    selectedGroup: '全部',
  });

  // 当前频道播放尝试记录（用于边缘代理→中转自动切换）
  const playAttemptRef = useRef<{ channelId: string; index: number }>({
    channelId: '',
    index: 0,
  });

  // 直播源
  const [configSources, setConfigSources] = useState<LiveSource[]>([]);
  const [customSources, setCustomSources] = useState<LiveSource[]>([]);
  const [sourcesLoaded, setSourcesLoaded] = useState(false);

  // 当前源 / 频道
  const [currentSource, setCurrentSource] = useState<LiveSource | null>(null);
  const [channels, setChannels] = useState<LiveChannel[]>([]);
  const [channelLoading, setChannelLoading] = useState(false);
  const [channelError, setChannelError] = useState<string | null>(null);
  const [currentChannel, setCurrentChannel] = useState<LiveChannel | null>(
    null,
  );

  // EPG 节目单：频道 id -> { now, next }
  const [programs, setPrograms] = useState<
    Record<
      string,
      {
        now?: { title: string; start: number; stop: number };
        next?: { title: string; start: number; stop: number };
      }
    >
  >({});

  // 分组 / 搜索
  const [selectedGroup, setSelectedGroup] = useState<string>('全部');
  const [keyword, setKeyword] = useState('');

  // 导入
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSourceName, setNewSourceName] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  // 播放
  const [isVideoLoading, setIsVideoLoading] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const [playTip, setPlayTip] = useState<string | null>(null);
  const [castOpen, setCastOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [showRelayForm, setShowRelayForm] = useState(false);
  const [relayBase, setRelayBase] = useState('');

  const allSources = [...configSources, ...customSources];

  // 同步最新状态到 ref（供定时预加载使用）
  useEffect(() => {
    stateRef.current = {
      channels,
      currentChannel,
      currentSource,
      keyword,
      selectedGroup,
    };
  }, [channels, currentChannel, currentSource, keyword, selectedGroup]);

  // 加载播放器库 + 直播源
  useEffect(() => {
    if (typeof window !== 'undefined') {
      import('artplayer').then((mod) => {
        Artplayer = mod.default;
      });
      import('hls.js').then((mod) => {
        Hls = mod.default;
      });
      import('mpegts.js').then((mod) => {
        Mpegts = mod.default || mod;
      });
      setCustomSources(loadCustomSources());
      setRelayBase(getLiveRelayBase());
    }

    const fetchSources = async () => {
      try {
        const res = await fetch('/api/live/sources');
        if (res.ok) {
          const data = await res.json();
          setConfigSources(Array.isArray(data.data) ? data.data : []);
        }
      } catch (err) {
        console.error('获取直播源失败:', err);
      } finally {
        setSourcesLoaded(true);
      }
    };

    fetchSources();

    return () => {
      cancelPreload();
      if (mpegtsRef.current) {
        try {
          mpegtsRef.current.unload?.();
          mpegtsRef.current.destroy?.();
        } catch (err) {
          // 忽略
        }
        mpegtsRef.current = null;
      }
      if (mainHlsRef.current) {
        try {
          mainHlsRef.current.destroy();
        } catch (err) {
          // 忽略
        }
        mainHlsRef.current = null;
      }
      if (artPlayerRef.current) {
        artPlayerRef.current.destroy();
        artPlayerRef.current = null;
      }
    };
  }, []);

  // URL 参数自动播放
  useEffect(() => {
    if (!sourcesLoaded || allSources.length === 0) return;
    const sourceKey = searchParams.get('source');
    const channelId = searchParams.get('id');
    if (sourceKey && channelId) {
      const source = allSources.find((s) => s.key === sourceKey);
      if (source) {
        handleSourceSelect(source, channelId);
      }
    }
  }, [sourcesLoaded, configSources.length, customSources.length]);

  // 为频道列表拉取 EPG 节目单（异步填充，不阻塞频道列表与播放）
  const fetchProgramsForChannels = async (
    list: LiveChannel[],
    epgUrl?: string,
    cacheKey?: string,
  ) => {
    if (!epgUrl || list.length === 0) return;
    try {
      const res = await fetch('/api/live/epg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: epgUrl,
          channels: list.map((ch) => ({
            id: ch.id,
            tvgId: ch.tvgId,
            name: ch.name,
          })),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.programs) {
        setPrograms((prev) => ({ ...prev, ...data.programs }));
        // 顺带把节目单存进频道缓存，复访直接可用
        if (cacheKey) {
          try {
            const cache = loadChannelCache();
            if (cache[cacheKey]) {
              cache[cacheKey].programs = data.programs;
              saveChannelCache(cache);
            }
          } catch (err) {
            // 忽略缓存写入失败
          }
        }
      }
    } catch (err) {
      console.error('EPG 加载失败:', err);
    }
  };

  // 选择直播源：加载频道列表
  const handleSourceSelect = async (
    source: LiveSource,
    autoChannelId?: string,
  ) => {
    setCurrentSource(source);
    setCurrentChannel(null);
    setChannels([]);
    setPrograms({});
    cancelPreload();
    setChannelError(null);

    // 文件导入的源已内嵌频道
    if (
      Array.isArray((source as any).channels) &&
      (source as any).channels.length > 0
    ) {
      const embedded = (source as any).channels as LiveChannel[];
      setChannels(embedded);
      // 内嵌源走独立 EPG 接口
      fetchProgramsForChannels(embedded, (source as any).epg || source.epg);
      if (autoChannelId) {
        const found = (source as any).channels.find(
          (ch: LiveChannel) => ch.id === autoChannelId,
        );
        if (found) handleChannelSelect(found);
      }
      return;
    }

    // URL 源：优先使用缓存
    const cache = loadChannelCache();
    const cached = cache[source.key];
    if (cached && Date.now() - cached.fetchedAt < 30 * 60 * 1000) {
      setChannels(cached.channels);
      // 命中缓存时也要恢复 EPG 节目单，否则二次打开源节目单会消失
      if (cached.programs && typeof cached.programs === 'object') {
        setPrograms(cached.programs as any);
      } else if (cached.tvgUrl || (source as any).epg) {
        // 缓存里没存节目单时异步补拉一次
        fetchProgramsForChannels(
          cached.channels,
          cached.tvgUrl || (source as any).epg,
        );
      }
      if (autoChannelId) {
        const found = cached.channels.find((ch) => ch.id === autoChannelId);
        if (found) handleChannelSelect(found);
      }
      return;
    }

    setChannelLoading(true);
    try {
      const params = new URLSearchParams({
        url: source.url,
        source: source.key,
      });
      if (source.ua) params.set('ua', source.ua);

      const res = await fetch(`/api/live/channels?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '加载频道失败');
      }

      const nextChannels: LiveChannel[] = Array.isArray(data.channels)
        ? data.channels
        : [];
      setChannels(nextChannels);
      // EPG 改为异步填充：频道先出，节目单随后补（不再阻塞列表）
      fetchProgramsForChannels(
        nextChannels,
        data.tvgUrl || (source as any).epg || source.epg,
        source.key,
      );

      const nextCache = loadChannelCache();
      nextCache[source.key] = {
        channels: nextChannels,
        fetchedAt: Date.now(),
        tvgUrl: data.tvgUrl || undefined,
      };
      saveChannelCache(nextCache);

      if (autoChannelId) {
        const found = nextChannels.find((ch) => ch.id === autoChannelId);
        if (found) handleChannelSelect(found);
      }
    } catch (err) {
      setChannelError(err instanceof Error ? err.message : '加载频道失败');
    } finally {
      setChannelLoading(false);
    }
  };

  // 分组列表
  const groups = [
    '全部',
    ...Array.from(new Set(channels.map((ch) => ch.group))),
  ];

  const filteredChannels = channels.filter((ch) => {
    const groupOk = selectedGroup === '全部' || ch.group === selectedGroup;
    const keywordOk =
      !keyword || ch.name.toLowerCase().includes(keyword.toLowerCase());
    return groupOk && keywordOk;
  });

  // 取消预加载
  const cancelPreload = () => {
    if (preloadTimerRef.current) {
      window.clearTimeout(preloadTimerRef.current);
      preloadTimerRef.current = null;
    }
    if (preloadRef.current) {
      try {
        preloadRef.current.hls?.destroy();
      } catch (err) {
        // 忽略
      }
      try {
        preloadRef.current.tsPlayer?.unload?.();
        preloadRef.current.tsPlayer?.destroy?.();
      } catch (err) {
        // 忽略
      }
      preloadRef.current.video?.remove();
      preloadRef.current = null;
    }
  };

  // 播放地址候选：TS 频道在配置了转播中转时优先走中转 HLS（原生播放，
  // 接近 APTV 体验），其次本站边缘代理（mpegts.js），中转透传兜底
  const getPlaybackCandidates = (channel: LiveChannel): string[] => {
    const base = getLivePlaybackCandidates(channel.url, currentSource?.ua);
    if (!isM3u8Url(channel.url)) {
      const relayHls = getLiveRelayHlsUrl(channel.url, currentSource?.ua);
      if (relayHls) return [relayHls, ...base];
    }
    return base;
  };

  // 尝试切换下一个播放通道（边缘→中转）；返回是否已切换
  const tryNextPlaybackCandidate = (
    video: HTMLVideoElement,
    channel: LiveChannel,
    fromIndex: number,
  ): boolean => {
    // 防止切换频道后旧回调继续操作
    if (playAttemptRef.current.channelId !== channel.id) return false;
    const candidates = getPlaybackCandidates(channel);
    const next = fromIndex + 1;
    if (next >= candidates.length) return false;
    playAttemptRef.current.index = next;
    const nextUrl = candidates[next];
    // 清理旧播放器实例
    if (video.hls) {
      try {
        video.hls.stopLoad?.();
        video.hls.detachMedia?.();
        video.hls.destroy?.();
      } catch (err) {
        // 忽略
      }
      video.hls = null;
      mainHlsRef.current = null;
    }
    if (mpegtsRef.current) {
      try {
        mpegtsRef.current.unload?.();
        mpegtsRef.current.destroy?.();
      } catch (err) {
        // 忽略
      }
      mpegtsRef.current = null;
    }
    setPlayError(null);
    setIsVideoLoading(true);
    if (isRelayHlsUrl(nextUrl) || isM3u8Url(channel.url)) {
      createHlsForVideo(video, nextUrl, channel, next);
    } else {
      createDirectPlayback(video, nextUrl, channel, next);
    }
    return true;
  };

  // 为指定 video 创建 HLS 实例（带自动恢复）
  const createHlsForVideo = (
    video: HTMLVideoElement,
    url: string,
    channel: LiveChannel,
    attemptIndex = 0,
  ) => {
    // 清理同一 video 上的旧 HLS 实例，避免双实例抢解码
    if (video.hls) {
      try {
        video.hls.destroy?.();
      } catch (err) {
        // 忽略
      }
      if (mainHlsRef.current === video.hls) mainHlsRef.current = null;
      video.hls = null;
    }
    // 无 MSE 的环境（典型是 iOS Safari）：Hls.js 根本跑不了，但系统原生
    // 支持 HLS —— 此前这里静默失败，是 iPhone 上 m3u8/中转流黑屏的根因
    const hlsSupported =
      Hls && typeof (Hls as any).isSupported === 'function'
        ? (Hls as any).isSupported()
        : !!Hls;
    if (!hlsSupported) {
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.onerror = () => {
          if (!tryNextPlaybackCandidate(video, channel, attemptIndex)) {
            setIsVideoLoading(false);
            setPlayError(t('livePlayFailed'));
          }
        };
        video.src = url;
        video.play().catch(() => {
          // 自动播放被拦截时等用户手势，不报播放错误
        });
        return;
      }
      console.error('当前浏览器不支持 HLS 播放');
      setIsVideoLoading(false);
      setPlayError(t('livePlayFailed'));
      return;
    }
    const hls = new Hls({
      debug: false,
      enableWorker: true,
      lowLatencyMode: false, // 慢速中转下关闭 LL-HLS 追边，避免反复卡顿
      liveSyncDurationCount: 6, // 起播前多缓冲 6 个分片，抗网络抖动
      liveMaxLatencyDurationCount: 12,
      maxBufferLength: 60,
      backBufferLength: 30,
      maxBufferSize: 120 * 1000 * 1000,
      startPosition: -1,
      startFragPrefetch: true,
      capLevelToPlayerSize: true,
      fragLoadingMaxRetry: 6,
      fragLoadingRetryDelay: 500,
      fragLoadingMaxRetryTimeout: 30000,
      manifestLoadingMaxRetry: 5,
      manifestLoadingRetryDelay: 500,
      levelLoadingMaxRetry: 5,
    });
    (hls as any).moontvRetries = 0;
    hls.loadSource(url);
    hls.attachMedia(video);
    video.hls = hls;
    mainHlsRef.current = hls;

    hls.on(Hls.Events.ERROR, (event: any, data: any) => {
      if (!data.fatal) return;
      switch (data.type) {
        case Hls.ErrorTypes.NETWORK_ERROR: {
          const retries = (hls as any).moontvRetries || 0;
          if (retries < 3) {
            (hls as any).moontvRetries = retries + 1;
            setTimeout(
              () => {
                try {
                  hls.startLoad();
                } catch (err) {
                  // 忽略
                }
              },
              800 * (retries + 1),
            );
          } else if (tryNextPlaybackCandidate(video, channel, attemptIndex)) {
            try {
              hls.destroy();
            } catch (err) {
              // 忽略
            }
            if (mainHlsRef.current === hls) mainHlsRef.current = null;
          } else {
            setIsVideoLoading(false);
            setPlayError(t('livePlayFailed'));
            try {
              hls.destroy();
            } catch (err) {
              // 忽略
            }
            if (mainHlsRef.current === hls) mainHlsRef.current = null;
          }
          break;
        }
        case Hls.ErrorTypes.MEDIA_ERROR:
          hls.recoverMediaError();
          break;
        default:
          if (tryNextPlaybackCandidate(video, channel, attemptIndex)) {
            try {
              hls.destroy();
            } catch (err) {
              // 忽略
            }
            if (mainHlsRef.current === hls) mainHlsRef.current = null;
          } else {
            setIsVideoLoading(false);
            setPlayError(t('livePlayFailed'));
            try {
              hls.destroy();
            } catch (err) {
              // 忽略
            }
            if (mainHlsRef.current === hls) mainHlsRef.current = null;
          }
          break;
      }
    });
  };

  // 直链流（flv / ts / udp 组播桥接等非 m3u8 源）：优先用 mpegts.js，失败回退原生播放
  const createDirectPlayback = (
    video: HTMLVideoElement,
    url: string,
    channel: LiveChannel,
    attemptIndex = 0,
  ) => {
    // 清理旧的 HLS / 原生 src
    if (video.hls) {
      try {
        video.hls.stopLoad();
        video.hls.detachMedia();
        video.hls.destroy();
      } catch (err) {
        // 忽略
      }
      video.hls = null;
      mainHlsRef.current = null;
    }
    if (mpegtsRef.current) {
      try {
        mpegtsRef.current.unload?.();
        mpegtsRef.current.destroy?.();
      } catch (err) {
        // 忽略
      }
      mpegtsRef.current = null;
    }
    video.removeAttribute('src');
    try {
      video.load();
    } catch (err) {
      // 忽略
    }

    const channelUrl = channel.url;
    const needsMse =
      isUdpStreamUrl(channelUrl) || /\.(flv|ts|m2ts|mpeg)(\?|$)/i.test(channelUrl);
    if (needsMse && Mpegts && typeof Mpegts.isSupported === 'function' && Mpegts.isSupported()) {
      try {
        // 看门狗：直播流卡死（currentTime 长时间不前进）或断流时自动重连
        const recoveryKey = `${channel.id}#${attemptIndex}`;
        const scheduleRecover = () => {
          const used = tsRecoveryRef.current[recoveryKey] || 0;
          if (used >= 3) {
            // 重连次数用尽 → 换下一个通道 / 报错（不再回退原生播放：
            // 浏览器原生不支持裸 TS 流，回退只会黑屏无声）
            if (!tryNextPlaybackCandidate(video, channel, attemptIndex)) {
              setIsVideoLoading(false);
              setPlayError(t('livePlayFailed'));
            }
            return;
          }
          tsRecoveryRef.current[recoveryKey] = used + 1;
          if (tsWatchdogRef.current) {
            window.clearInterval(tsWatchdogRef.current);
            tsWatchdogRef.current = null;
          }
          window.setTimeout(() => {
            if (playAttemptRef.current.channelId !== channel.id) return;
            createDirectPlayback(video, url, channel, attemptIndex);
          }, 800);
        };
        const player = Mpegts.createPlayer(
          { type: 'mpegts', isLive: true, url, cors: true },
          {
            enableWorker: true,
            enableStashBuffer: true,
            // 原 8MB 暂存 ≈ 1080p 约 13 秒数据：起播慢、卡后恢复慢，是卡顿主因之一
            stashInitialSize: 512 * 1024,
            isLive: true,
            // 开启追赶直播边缘并限制最大延迟，避免缓冲越积越厚最终卡死
            liveBufferLatencyChasing: true,
            liveBufferLatencyMaxLatency: 3,
            liveBufferLatencyMinRemain: 0.5,
            fixAudioTimestampGap: true,
            autoCleanupSourceBuffer: true,
          },
        );
        player.attachMediaElement(video);
        mpegtsRef.current = player;
        player.on(Mpegts.Events.ERROR, () => {
          try {
            player.unload?.();
            player.destroy?.();
          } catch (err) {
            // 忽略
          }
          if (mpegtsRef.current === player) mpegtsRef.current = null;
          scheduleRecover();
        });
        // 直播流结束（上游断开）→ 自动重连
        if (Mpegts.Events.LOADING_COMPLETE) {
          player.on(Mpegts.Events.LOADING_COMPLETE, () => {
            scheduleRecover();
          });
        }
        player.load();
        player.play();
        // 成功出画后清零重连计数，并启动卡死看门狗
        const onPlaying = () => {
          tsRecoveryRef.current[recoveryKey] = 0;
          setIsVideoLoading(false);
        };
        video.addEventListener('playing', onPlaying);
        if (tsWatchdogRef.current) {
          window.clearInterval(tsWatchdogRef.current);
        }
        let lastTime = -1;
        let stallTicks = 0;
        tsWatchdogRef.current = window.setInterval(() => {
          if (playAttemptRef.current.channelId !== channel.id) return;
          if (mpegtsRef.current !== player) return;
          if (video.paused || video.ended) {
            lastTime = video.currentTime;
            return;
          }
          if (Math.abs(video.currentTime - lastTime) > 0.01) {
            lastTime = video.currentTime;
            stallTicks = 0;
          } else {
            stallTicks++;
            // 连续约 8 秒画面不前进 → 判定卡死，重连
            if (stallTicks >= 2) {
              stallTicks = 0;
              try {
                player.unload?.();
                player.destroy?.();
              } catch (err) {
                // 忽略
              }
              if (mpegtsRef.current === player) mpegtsRef.current = null;
              scheduleRecover();
            }
          }
        }, 4000);
        return;
      } catch (err) {
        console.error('创建 mpegts 播放器失败:', err);
        if (mpegtsRef.current) {
          try {
            mpegtsRef.current.destroy?.();
          } catch (err2) {
            // 忽略
          }
          mpegtsRef.current = null;
        }
      }
    }
    // 其他直链（mp4 等）直接原生播放
    video.onerror = () => {
      if (!tryNextPlaybackCandidate(video, channel, attemptIndex)) {
        setIsVideoLoading(false);
        setPlayError(t('livePlayFailed'));
      }
    };
    video.src = url;
    video.play();
  };

  // 首次创建播放器
  const initPlayer = (channel: LiveChannel) => {
    setTimeout(() => {
      try {
        if (!Artplayer || !artRef.current) {
          setIsVideoLoading(false);
          setPlayError(t('playerLoading'));
          return;
        }

        Artplayer.PLAYBACK_RATE = [0.5, 0.75, 1, 1.25, 1.5, 2];
        const targetUrl = getPlaybackCandidates(channel)[0];
        artPlayerRef.current = new Artplayer({
          container: artRef.current,
          url: targetUrl,
          volume: 0.8,
          isLive: true,
          muted: false,
          autoplay: true,
          pip: true,
          autoSize: false,
          autoMini: false,
          screenshot: false,
          setting: false,
          loop: false,
          flip: false,
          playbackRate: true,
          aspectRatio: false,
          fullscreen: true,
          fullscreenWeb: true,
          mutex: true,
          playsInline: true,
          airplay: true,
          theme: '#22c55e',
          lang: 'zh-cn',
          hotkey: false,
          moreVideoAttr: {
            crossOrigin: 'anonymous',
          },
          customType: {
            m3u8: (video: HTMLVideoElement, url: string) => {
              // 按候选地址分流：中转 HLS / m3u8 频道走 HLS，直链流走 mpegts/原生
              if (isRelayHlsUrl(url) || isM3u8Url(channel.url)) {
                createHlsForVideo(video, url, channel, 0);
              } else {
                createDirectPlayback(video, url, channel, 0);
              }
            },
          },
        });

        artPlayerRef.current.on('ready', () => {
          setIsVideoLoading(false);
        });
        artPlayerRef.current.on('error', () => {
          setIsVideoLoading(false);
          setPlayError(t('livePlayFailed'));
        });
        artPlayerRef.current.on('video:error', () => {
          setIsVideoLoading(false);
          setPlayError(t('livePlayFailed'));
        });
      } catch (err) {
        console.error('创建播放器失败:', err);
        setIsVideoLoading(false);
        setPlayError(t('playerCreateFailed'));
      }
    }, 50);
  };

  // 在已有播放器上切换频道（复用同一实例，避免销毁重建导致卡顿/重音）
  const playChannelInPlayer = (channel: LiveChannel) => {
    const player = artPlayerRef.current;
    if (!player) return;
    const candidates = getPlaybackCandidates(channel);
    const attemptIdx = Math.min(playAttemptRef.current.index, candidates.length - 1);
    const targetUrl = candidates[attemptIdx] || candidates[0];
    const video = player.video as HTMLVideoElement;

    // 先清理上一个直链流播放器（mpegts）
    if (mpegtsRef.current) {
      try {
        mpegtsRef.current.unload?.();
        mpegtsRef.current.destroy?.();
      } catch (err) {
        // 忽略
      }
      mpegtsRef.current = null;
    }

    // 直链流：配置了转播中转时优先走中转 HLS（原生解码，接近 APTV）；
    // 否则 mpegts.js / 原生播放（经代理，规避混合内容/防盗链）。
    // 保持 loading 态直至真正出画（playing 事件里清除），不再假装已加载
    if (!isM3u8Url(channel.url)) {
      setIsVideoLoading(true);
      if (isRelayHlsUrl(targetUrl)) {
        // 切走上一个 HLS 实例的复用状态，createHlsForVideo 会新建
        if (video.hls) {
          try {
            video.hls.destroy?.();
          } catch (err) {
            // 忽略
          }
          video.hls = null;
          mainHlsRef.current = null;
        }
        createHlsForVideo(video, targetUrl, channel, attemptIdx);
        return;
      }
      createDirectPlayback(video, targetUrl, channel, attemptIdx);
      return;
    }

    // m3u8：复用同一 HLS 实例，快速无缝切换
    const hls = video.hls || mainHlsRef.current;
    if (hls) {
      try {
        (hls as any).moontvRetries = 0;
        hls.stopLoad();
        hls.detachMedia();
        hls.loadSource(targetUrl);
        hls.attachMedia(video);
        hls.startLoad();
        mainHlsRef.current = hls;
        video.hls = hls;
        player.play();
      } catch (err) {
        // 复用失败则重建
        try {
          hls.destroy();
        } catch (err2) {
          // 忽略
        }
        video.hls = null;
        mainHlsRef.current = null;
        createHlsForVideo(video, targetUrl, channel, attemptIdx);
        player.play();
      }
      return;
    }

    createHlsForVideo(video, targetUrl, channel, attemptIdx);
    player.play();
  };

  // 尝试使用预加载的频道（已缓冲，切换近乎无缝）
  const tryConsumePreload = (channel: LiveChannel): boolean => {
    const preloaded = preloadRef.current;
    const player = artPlayerRef.current;
    if (!preloaded || !player) return false;
    const targetUrl = getPlaybackCandidates(channel)[0];
    if (preloaded.url !== targetUrl) return false;

    try {
      const video = player.video as HTMLVideoElement;
      if (mpegtsRef.current) {
        try {
          mpegtsRef.current.unload?.();
          mpegtsRef.current.destroy?.();
        } catch (err) {
          // 忽略
        }
        mpegtsRef.current = null;
      }
      const oldHls = mainHlsRef.current;
      if (oldHls && oldHls !== preloaded.hls) {
        try {
          oldHls.stopLoad();
          oldHls.detachMedia();
          oldHls.destroy();
        } catch (err) {
          // 忽略
        }
      }

      // 注意：TS/udp 频道不再走预加载接管。mpegts.js 的 detachMediaElement()
      // 会 shutdown 并销毁 MSE 控制器，已缓冲的初始化段随之丢失，接管到主
      // video 后新 MSE 没有 init segment 必然黑屏无画面（此前“切台无画面”的
      // 根因）。TS 频道改为快速冷启动切台（小暂存 + 追边），见 createDirectPlayback。

      let transferred = false;
      if (typeof preloaded.hls.transferMedia === 'function') {
        const mse = preloaded.hls.transferMedia();
        if (mse && typeof URL !== 'undefined') {
          video.src = URL.createObjectURL(mse);
          preloaded.hls.attachMedia(video);
          transferred = true;
        }
      }
      if (!transferred) {
        preloaded.hls.detachMedia();
        preloaded.hls.attachMedia(video);
        preloaded.hls.startLoad();
      }
      mainHlsRef.current = preloaded.hls;
      video.hls = preloaded.hls;
      preloaded.video.remove();
      preloadRef.current = null;
      setIsVideoLoading(false);
      player.play();
      return true;
    } catch (err) {
      try {
        preloaded.hls?.destroy();
      } catch (err2) {
        // 忽略
      }
      try {
        preloaded.tsPlayer?.unload?.();
        preloaded.tsPlayer?.destroy?.();
      } catch (err2) {
        // 忽略
      }
      preloaded.video?.remove();
      preloadRef.current = null;
      return false;
    }
  };

  // 预加载指定频道（默认下一个频道；也用于悬停预取）
  const startPreload = (target?: LiveChannel) => {
    const s = stateRef.current;
    const current = s.currentChannel;
    const source = s.currentSource;
    if (!current || !source || s.channels.length === 0) return;
    if (typeof window === 'undefined') return;
    if (preloadRef.current) cancelPreload();

    let next: LiveChannel | undefined = target;
    if (!next) {
      const list = s.channels.filter((ch) => {
        const groupOk =
          s.selectedGroup === '全部' || ch.group === s.selectedGroup;
        const keywordOk =
          !s.keyword ||
          ch.name.toLowerCase().includes(s.keyword.toLowerCase());
        return groupOk && keywordOk;
      });
      const idx = list.findIndex((ch) => ch.id === current.id);
      if (idx < 0 || list.length < 2) return;
      next = list[(idx + 1) % list.length];
    }
    if (!next || next.id === current.id) return;

    const targetUrl = getPlaybackCandidates(next)[0];
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    video.style.display = 'none';
    document.body.appendChild(video);

    // 非 m3u8（ts/flv/udp）：不做 MSE 预加载接管（detach 会销毁 MSE，
    // 接管后必然黑屏，详见 tryConsumePreload 注释）。TS 切台走快速冷启动。
    if (!isM3u8Url(next.url)) {
      video.remove();
      return;
    }

    if (!Hls) {
      video.remove();
      return;
    }
    const hls = new Hls({
      debug: false,
      enableWorker: true,
      lowLatencyMode: false,
      liveSyncDurationCount: 6,
      liveMaxLatencyDurationCount: 12,
      maxBufferLength: 30,
      backBufferLength: 0,
      startFragPrefetch: true,
      capLevelToPlayerSize: true,
      fragLoadingMaxRetry: 4,
      manifestLoadingMaxRetry: 3,
    });
    hls.loadSource(targetUrl);
    hls.attachMedia(video);
    hls.on(Hls.Events.ERROR, () => {
      // 只清理属于自己的预加载，避免误杀后来新建的预加载实例
      if (preloadRef.current?.hls === hls) cancelPreload();
    });
    preloadRef.current = { url: targetUrl, hls, video };
  };

  // 悬停频道项时预取（防抖），让任意切台都更快
  const hoverPrefetchTimer = useRef<number | null>(null);
  const handleChannelHover = (channel: LiveChannel) => {
    if (channel.id === currentChannel?.id) return;
    if (hoverPrefetchTimer.current) {
      window.clearTimeout(hoverPrefetchTimer.current);
    }
    hoverPrefetchTimer.current = window.setTimeout(() => {
      const s = stateRef.current;
      if (s.currentChannel?.id === channel.id) return;
      if (
        preloadRef.current &&
        preloadRef.current.url === getPlaybackCandidates(channel)[0]
      ) {
        return;
      }
      startPreload(channel);
    }, 350);
  };

  // 选择频道播放（无缝切换）
  const handleChannelSelect = (channel: LiveChannel) => {
    setCurrentChannel(channel);
    setPlayError(null);
    setIsVideoLoading(true);
    // 手动切台重置 TS 看门狗与重连计数
    if (tsWatchdogRef.current) {
      window.clearInterval(tsWatchdogRef.current);
      tsWatchdogRef.current = null;
    }
    tsRecoveryRef.current = {};
    playAttemptRef.current = { channelId: channel.id, index: 0 };

    if (!artPlayerRef.current) {
      // 首次选择：创建播放器
      initPlayer(channel);
      return;
    }

    // 命中预加载 → 近乎无缝切换
    if (tryConsumePreload(channel)) return;

    // 未命中：先取消残留预加载，避免隐藏播放器在后台继续拉流抢带宽
    cancelPreload();

    // 常规切换：复用同一播放器
    playChannelInPlayer(channel);
  };

  // 当前频道稳定播放后预加载下一个频道
  useEffect(() => {
    if (!currentChannel) {
      cancelPreload();
      return;
    }
    if (preloadTimerRef.current) {
      window.clearTimeout(preloadTimerRef.current);
    }
    preloadTimerRef.current = window.setTimeout(() => {
      startPreload();
    }, 6000);
    return () => {
      if (preloadTimerRef.current) {
        window.clearTimeout(preloadTimerRef.current);
        preloadTimerRef.current = null;
      }
    };
  }, [currentChannel?.id, currentChannel?.url]);

  // 复制频道地址
  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setPlayTip(t('copied'));
    } catch (err) {
      setPlayTip(url);
    }
    window.setTimeout(() => setPlayTip(null), 3000);
  };

  const handleCast = () => {
    setCastOpen(true);
  };

  // 投屏目标地址（绝对地址，供电视/盒子拉流）
  const buildCastTarget = () => {
    const ch = currentChannel;
    if (!ch) return null;
    return {
      // TS 流走 stream.ts 端点并带 kind，电视端据此选 mpegts.js 而非 HLS
      url: toAbsoluteUrl(getLiveCastProxyUrl(ch.url, currentSource?.ua)),
      title: ch.name,
      kind: isM3u8Url(ch.url) ? 'm3u8' : 'ts',
    };
  };

  // 下载/录制当前直播：点一下开始，再点一下停止并保存（流式落盘）
  const recordingRef = useRef<
    | import('@/lib/download').LiveRecording
    | import('@/lib/download').ElementRecording
    | null
  >(null);

  const handleLiveDownload = async () => {
    const ch = currentChannel;
    if (!ch) return;

    // 正在录制 → 停止并保存
    if (recordingRef.current) {
      const rec = recordingRef.current;
      recordingRef.current = null;
      try {
        setPlayTip(t('downloadingLive'));
        await rec.stop();
        setPlayTip(t('liveSaved'));
      } catch (err) {
        setPlayError(err instanceof Error ? err.message : '保存失败');
      } finally {
        setDownloading(false);
        window.setTimeout(() => setPlayTip(null), 4000);
      }
      return;
    }

    if (downloading) return;
    setDownloading(true);
    setPlayError(null);
    setPlayTip(t('downloadingLive'));
    try {
      const title = ch.name.replace(/[\\/:*?"<>|]/g, '_').trim() || '直播';
      if (isM3u8Url(ch.url)) {
        const video = artPlayerRef.current?.video as HTMLVideoElement | undefined;
        const canRecord =
          video &&
          typeof MediaRecorder !== 'undefined' &&
          typeof (video as any).captureStream === 'function';
        if (!canRecord) {
          setPlayTip(t('liveRecordUnsupported'));
          setDownloading(false);
          return;
        }
        recordingRef.current = startElementRecording(
          video as HTMLVideoElement,
          title,
          (elapsed) =>
            setPlayTip(
              `${t('recordingLive')} ${elapsed}s · ${t('stopRecording')}`,
            ),
        );
      } else {
        recordingRef.current = await startLiveRecording(
          getLivePlaybackProxyUrl(ch.url, currentSource?.ua),
          title,
          {
            directUrl: ch.url,
            onProgress: (elapsed) =>
              setPlayTip(
                `${t('recordingLive')} ${elapsed}s · ${t('stopRecording')}`,
              ),
          },
        );
      }
    } catch (err) {
      recordingRef.current = null;
      setDownloading(false);
      setPlayError(err instanceof Error ? err.message : '下载失败');
      window.setTimeout(() => setPlayTip(null), 4000);
    }
  };

  // 保存直播中转服务地址
  const handleSaveRelay = (base?: string) => {
    const value = base !== undefined ? base : relayBase;
    setLiveRelayBase(value);
    setRelayBase(value);
    setPlayTip(value.trim() ? t('relaySaved') : t('relayCleared'));
    window.setTimeout(() => setPlayTip(null), 3000);
  };

  // 通过 URL 导入
  const handleImportByUrl = async () => {
    if (!newSourceName.trim() || !newSourceUrl.trim()) {
      setImportError('请输入名称和地址');
      return;
    }
    setImporting(true);
    setImportError(null);
    try {
      // 先验证并获取频道数
      const params = new URLSearchParams({
        url: newSourceUrl.trim(),
        source: `custom-${Date.now()}`,
      });
      const res = await fetch(`/api/live/channels?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '导入失败');
      }

      const source: LiveSource = {
        key: `custom-${Date.now()}`,
        name: newSourceName.trim(),
        url: newSourceUrl.trim(),
        from: 'custom',
        channelNumber: Array.isArray(data.channels) ? data.channels.length : 0,
      };

      const next = [...loadCustomSources(), source];
      saveCustomSources(next);
      setCustomSources(next);
      setShowAddForm(false);
      setNewSourceName('');
      setNewSourceUrl('');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '导入失败');
    } finally {
      setImporting(false);
    }
  };

  // 通过文件导入（客户端解析）
  const handleFileImport = (file: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const content = String(reader.result || '');
        const sourceKey = `custom-${Date.now()}`;
        const result = parseLiveContent(sourceKey, content);
        if (result.channels.length === 0) {
          setImportError('文件中没有解析到频道');
          return;
        }
        const source: LiveSource = {
          key: sourceKey,
          name: file.name.replace(/\.(m3u|m3u8|txt)$/i, '') || '文件导入',
          url: '',
          from: 'custom',
          channelNumber: result.channels.length,
          // 内嵌频道（文件导入不需要服务器）
          channels: result.channels as any,
          // 保存 EPG 地址，供节目单使用
          epg: result.tvgUrl || undefined,
        };
        const next = [...loadCustomSources(), source];
        saveCustomSources(next);
        setCustomSources(next);
        setShowAddForm(false);
        setImportError(null);
      } catch (err) {
        setImportError('文件解析失败');
      }
    };
    reader.onerror = () => setImportError('文件读取失败');
    reader.readAsText(file);
  };

  const handleDeleteSource = (source: LiveSource) => {
    if (source.from !== 'custom') return;
    const next = loadCustomSources().filter((s) => s.key !== source.key);
    saveCustomSources(next);
    setCustomSources(next);
    if (currentSource?.key === source.key) {
      setCurrentSource(null);
      setCurrentChannel(null);
      setChannels([]);
      if (artPlayerRef.current) {
        artPlayerRef.current.destroy();
        artPlayerRef.current = null;
      }
    }
  };

  return (
    <PageLayout activePath='/live'>
      <div className='pb-24 pt-4 px-3 sm:px-6 space-y-4'>
        {/* 标题 */}
        <div className='flex items-center justify-between px-1'>
          <h1 className='text-2xl font-bold text-gray-800 dark:text-gray-200 flex items-center gap-2'>
            <Radio className='w-6 h-6 text-green-500' />
            {t('liveTitle')}
          </h1>
          <div className='flex items-center gap-2'>
            <button
              onClick={() => setShowRelayForm((v) => !v)}
              title={t('relay')}
              className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm transition-colors ${relayBase
                ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'}`}
            >
              <Settings2 className='w-4 h-4' />
              {relayBase ? t('relayOn') : t('relay')}
            </button>
            <button
              onClick={() => setShowAddForm((v) => !v)}
              className='flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1.5 text-sm text-white hover:bg-green-700 transition-colors'
            >
              <Plus className='w-4 h-4' />
              {t('importM3u')}
            </button>
          </div>
        </div>

        {/* 直播中转设置 */}
        {showRelayForm && (
          <div className='rounded-xl bg-white dark:bg-gray-900 p-4 shadow ring-1 ring-gray-200/60 dark:ring-gray-800 space-y-2'>
            <p className='text-sm font-medium text-gray-800 dark:text-gray-200'>
              {t('relay')}
            </p>
            <p className='text-xs text-gray-500 dark:text-gray-400'>
              {t('relayHint')}
            </p>
            <div className='flex flex-wrap gap-2'>
              <input
                type='text'
                value={relayBase}
                onChange={(e) => setRelayBase(e.target.value)}
                placeholder='https://xxx.trycloudflare.com'
                className='flex-1 min-w-[200px] rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:border-green-500 focus:outline-none'
              />
              <button
                onClick={() => handleSaveRelay()}
                className='rounded-lg bg-green-600 px-4 py-2 text-sm text-white hover:bg-green-700 transition-colors'
              >
                {t('confirm')}
              </button>
              {relayBase && (
                <button
                  onClick={() => handleSaveRelay('')}
                  className='rounded-lg border border-gray-300 dark:border-gray-700 px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                >
                  {t('relayClear')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* 导入表单 */}
        {showAddForm && (
          <div className='rounded-xl bg-white dark:bg-gray-900 p-4 shadow ring-1 ring-gray-200/60 dark:ring-gray-800 space-y-3'>
            <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
              <input
                type='text'
                value={newSourceName}
                onChange={(e) => setNewSourceName(e.target.value)}
                placeholder={t('sourceName')}
                className='w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:border-green-500 focus:outline-none'
              />
              <input
                type='text'
                value={newSourceUrl}
                onChange={(e) => setNewSourceUrl(e.target.value)}
                placeholder={t('sourceUrl')}
                className='w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:border-green-500 focus:outline-none'
              />
            </div>
            <p className='text-xs text-gray-500 dark:text-gray-400'>
              {t('m3uImportHint')}
            </p>
            <div className='flex flex-wrap items-center gap-2'>
              <button
                onClick={handleImportByUrl}
                disabled={importing}
                className='flex items-center gap-1 rounded-lg bg-green-600 px-4 py-2 text-sm text-white hover:bg-green-700 disabled:opacity-50'
              >
                {importing ? (
                  <Loader2 className='w-4 h-4 animate-spin' />
                ) : (
                  <Plus className='w-4 h-4' />
                )}
                {t('addByUrl')}
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                className='flex items-center gap-1 rounded-lg border border-gray-300 dark:border-gray-700 px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
              >
                <Upload className='w-4 h-4' />
                {t('addByFile')}
              </button>
              <input
                ref={fileInputRef}
                type='file'
                accept='.m3u,.m3u8,.txt'
                className='hidden'
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileImport(file);
                  e.target.value = '';
                }}
              />
              <button
                onClick={() => {
                  setShowAddForm(false);
                  setImportError(null);
                }}
                className='flex items-center gap-1 rounded-lg px-4 py-2 text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
              >
                <X className='w-4 h-4' />
                {t('cancel')}
              </button>
            </div>
            {importError && (
              <p className='text-sm text-red-600 dark:text-red-400'>
                {importError}
              </p>
            )}
          </div>
        )}

        {/* 直播源选择 */}
        {sourcesLoaded && (
          <div className='flex gap-2 overflow-x-auto scrollbar-hide pb-1'>
            {allSources.map((source) => {
              const active = currentSource?.key === source.key;
              return (
                <button
                  key={source.key}
                  onClick={() => handleSourceSelect(source)}
                  className={`flex-shrink-0 flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-green-600 text-white'
                      : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 ring-1 ring-gray-200 dark:ring-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800'
                  }`}
                >
                  {source.name}
                  {source.channelNumber ? ` (${source.channelNumber})` : ''}
                  {source.from === 'custom' && (
                    <Trash2
                      className='w-3.5 h-3.5 opacity-60 hover:opacity-100'
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSource(source);
                      }}
                    />
                  )}
                </button>
              );
            })}
            {allSources.length === 0 && (
              <p className='text-sm text-gray-500 dark:text-gray-400 py-2'>
                {t('noSources')}
              </p>
            )}
          </div>
        )}

        {/* 播放器（选中源后常驻，切换时不会销毁容器） */}
        {(currentSource || currentChannel || isVideoLoading) && (
          <div className='relative'>
            <div
              ref={artRef}
              className='w-full aspect-video bg-black rounded-xl overflow-hidden'
            />
            {isVideoLoading && (
              <div className='absolute inset-0 flex items-center justify-center bg-black/60 rounded-xl'>
                <Loader2 className='w-8 h-8 animate-spin text-green-500' />
              </div>
            )}
            {playError && (
              <div className='absolute inset-x-0 bottom-0 bg-red-600/90 text-white text-xs px-3 py-2 flex items-center justify-between gap-2'>
                <span className='min-w-0 break-words'>{playError}</span>
                <div className='flex items-center gap-2 flex-shrink-0'>
                  {currentChannel && (
                    <button
                      onClick={() => handleChannelSelect(currentChannel)}
                      className='px-2 py-1 bg-white/20 rounded hover:bg-white/30 transition-colors'
                    >
                      重试
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 当前频道信息 */}
        {currentChannel && (
          <div className='flex items-center justify-between px-1'>
            <div className='flex items-center gap-2 min-w-0'>
              {currentChannel.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={currentChannel.logo}
                  alt={currentChannel.name}
                  className='w-8 h-8 rounded object-contain bg-gray-200 dark:bg-gray-800'
                  loading='lazy'
                />
              ) : (
                <Radio className='w-5 h-5 text-gray-400' />
              )}
              <div className='min-w-0'>
                <p className='text-sm font-medium text-gray-800 dark:text-gray-200 truncate'>
                  {currentChannel.name}
                </p>
                <p className='text-xs text-gray-500 dark:text-gray-400 truncate'>
                  {currentSource?.name} {'>'} {currentChannel.group}
                </p>
                {programs[currentChannel.id]?.now && (
                  <p className='text-xs truncate'>
                    <span className='text-green-600 dark:text-green-400'>
                      {t('nowPlaying')}：{programs[currentChannel.id]?.now?.title}
                    </span>
                    {programs[currentChannel.id]?.next?.title && (
                      <span className='text-gray-500 dark:text-gray-400'>
                        {' | '}
                        {t('upNext')}：
                        {programs[currentChannel.id]?.next?.title}
                      </span>
                    )}
                  </p>
                )}
              </div>
            </div>
            <div className='flex items-center gap-2 flex-shrink-0'>
              <button
                onClick={() => handleCopyUrl(currentChannel.url)}
                title={t('copyUrl')}
                className='flex items-center gap-1 rounded-lg bg-gray-100 dark:bg-gray-800 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors'
              >
                <svg
                  className='w-4 h-4'
                  viewBox='0 0 24 24'
                  fill='none'
                  stroke='currentColor'
                  strokeWidth='2'
                  strokeLinecap='round'
                  strokeLinejoin='round'
                >
                  <rect x='9' y='9' width='13' height='13' rx='2' />
                  <path d='M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' />
                </svg>
                {t('copyUrl')}
              </button>
              <button
                onClick={handleLiveDownload}
                title={downloading ? t('stopRecording') : t('download')}
                className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm transition-colors ${
                  downloading
                    ? 'bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-900/60'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                {downloading ? (
                  <span className='relative flex w-4 h-4'>
                    <span className='absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-60' />
                    <span className='relative inline-flex h-4 w-4 rounded-full bg-red-500' />
                  </span>
                ) : (
                  <Download className='w-4 h-4' />
                )}
                {downloading ? t('stopRecording') : t('download')}
              </button>
              <button
                onClick={handleCast}
                className='flex items-center gap-1 rounded-lg bg-gray-100 dark:bg-gray-800 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors'
              >
                <svg
                  className='w-4 h-4'
                  viewBox='0 0 24 24'
                  fill='none'
                  stroke='currentColor'
                  strokeWidth='2'
                  strokeLinecap='round'
                  strokeLinejoin='round'
                >
                  <path d='M2 16.1A5 5 0 0 1 5.9 20M2 12.05A9 9 0 0 1 9.95 20M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6' />
                  <circle cx='2' cy='20' r='1' />
                </svg>
                {t('cast')}
              </button>
            </div>
          </div>
        )}

        {/* 频道列表 */}
        <div className='rounded-xl bg-white dark:bg-gray-900 shadow ring-1 ring-gray-200/60 dark:ring-gray-800 overflow-hidden'>
          {/* 搜索 */}
          <div className='p-3 border-b border-gray-100 dark:border-gray-800'>
            <input
              type='text'
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder={t('searchChannels')}
              className='w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:border-green-500 focus:outline-none'
            />
          </div>

          {/* 分组 */}
          {channels.length > 0 && (
            <div className='flex gap-2 overflow-x-auto scrollbar-hide px-3 py-2 border-b border-gray-100 dark:border-gray-800'>
              {groups.map((group) => (
                <button
                  key={group}
                  onClick={() => setSelectedGroup(group)}
                  className={`flex-shrink-0 rounded-full px-3 py-1 text-xs transition-colors ${
                    selectedGroup === group
                      ? 'bg-green-600 text-white'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                  }`}
                >
                  {group}
                </button>
              ))}
            </div>
          )}

          {/* 频道 */}
          <div className='max-h-[50vh] overflow-y-auto'>
            {channelLoading ? (
              <div className='flex items-center justify-center py-12'>
                <Loader2 className='w-6 h-6 animate-spin text-gray-400' />
              </div>
            ) : channelError ? (
              <div className='px-4 py-8 text-center text-sm text-red-600 dark:text-red-400'>
                {channelError}
              </div>
            ) : !currentSource ? (
              <div className='px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400'>
                {t('noSources')}
              </div>
            ) : filteredChannels.length === 0 ? (
              <div className='px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400'>
                {t('noChannels')}
              </div>
            ) : (
              <ul>
                {filteredChannels.map((channel) => {
                  const active = currentChannel?.id === channel.id;
                  return (
                    <li key={channel.id}>
                      <button
                        onClick={() => handleChannelSelect(channel)}
                        onMouseEnter={() => handleChannelHover(channel)}
                        className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                          active
                            ? 'bg-green-50 dark:bg-green-900/20'
                            : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'
                        }`}
                      >
                        {channel.logo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={channel.logo}
                            alt={channel.name}
                            className='w-9 h-9 rounded object-contain bg-gray-100 dark:bg-gray-800 flex-shrink-0'
                            loading='lazy'
                          />
                        ) : (
                          <div className='w-9 h-9 rounded bg-gray-100 dark:bg-gray-800 flex items-center justify-center flex-shrink-0'>
                            <Radio className='w-4 h-4 text-gray-400' />
                          </div>
                        )}
                        <div className='flex-1 min-w-0'>
                          <p className='text-sm text-gray-800 dark:text-gray-200 truncate'>
                            {channel.name}
                          </p>
                          <p className='text-xs text-gray-500 dark:text-gray-400 truncate'>
                            {programs[channel.id]?.now?.title ? (
                              <span className='text-green-600 dark:text-green-400'>
                                {programs[channel.id]?.now?.title}
                              </span>
                            ) : (
                              channel.group
                            )}
                          </p>
                        </div>
                        <div
                          className={`w-2 h-2 rounded-full flex-shrink-0 ${
                            active
                              ? 'bg-green-500'
                              : 'bg-gray-300 dark:bg-gray-600'
                          }`}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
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

      {/* 播放提示浮层（复制等） */}
      {playTip && (
        <div className='moontv-toast fixed left-1/2 -translate-x-1/2 z-[8000] flex items-center gap-2 rounded-full bg-gray-900/90 dark:bg-gray-700/90 text-white text-sm px-4 py-2 shadow-lg'>
          {playTip}
        </div>
      )}
    </PageLayout>
  );
}

export default function LivePage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <LivePageClient />
    </Suspense>
  );
}
