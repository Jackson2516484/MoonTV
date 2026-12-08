/* eslint-disable no-console */

import { Directory, Filesystem } from '@capacitor/filesystem';

import { isMp4Data, TsToMp4Converter } from './remux';

// App 内下载落盘目录：必须是 Android 11+ 一定能写的目录。
// Directory.Documents 是公共 Documents 文件夹，Android 11+ 上应用无法用
// 直接文件 I/O 写入（scoped storage，目标 SDK 36），此前写到这里必然失败，
// 再回退到网页 <a download> 点击——在 WebView 里什么都不会发生，用户点了
// 下载却毫无反应。Directory.External 是应用专属外部目录
//（getExternalFilesDir），任何 Android 版本都可写、无需权限，卸载时随 App 清除。
export const DOWNLOAD_DIRECTORY = Directory.External;

// 已保存到设备的文件
export interface SavedFile {
  filename: string;
  // Filesystem 内的相对路径
  path: string;
  // 可分享/可打开的 URI（file://）
  uri: string;
}

// 把已保存的文件交给系统分享面板（可存到手机“下载/文件”、发给其他 App）。
// 返回 'shared' 表示已调起分享；返回 'path' 表示分享不可用，调用方应直接
// 把保存路径展示给用户。Share 插件未注册时（用户还没重编 APK）会抛错，
// 这里兜底到 Web Share API，再不行就返回 'path'，绝不静默失败。
export async function shareSavedFile(
  file: SavedFile,
  blob?: Blob,
): Promise<'shared' | 'path'> {
  try {
    const { Share } = await import('@capacitor/share');
    const uri = file.uri;
    if (uri.startsWith('file://')) {
      await Share.share({
        title: file.filename,
        dialogTitle: file.filename,
        files: [uri],
      });
    } else {
      await Share.share({
        title: file.filename,
        dialogTitle: file.filename,
        url: uri,
      });
    }
    return 'shared';
  } catch (err) {
    // 插件未注册（旧版 APK）或分享不可用，走回退
  }
  if (blob) {
    try {
      const f = new File([blob], file.filename, {
        type: blob.type || 'video/mp4',
      });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        await navigator.share({ files: [f], title: file.filename });
        return 'shared';
      }
    } catch (err) {
      // 用户取消或失败，走路径提示
    }
  }
  return 'path';
}

// 获取已保存文件的 URI（供分享面板使用）
async function getSavedFileUri(filename: string): Promise<string> {
  const { uri } = await Filesystem.getUri({
    path: filename,
    directory: DOWNLOAD_DIRECTORY,
  });
  return uri;
}

// 获取原始地址的 Referer（默认用其自身域名，规避防盗链）
function getReferer(url: string): string {
  try {
    return new URL(url).origin;
  } catch (err) {
    return '';
  }
}

// 构建下载代理地址
function getDownloadProxyUrl(
  url: string,
  referer: string,
  mode: 'segments' | 'raw' = 'raw',
): string {
  const params = new URLSearchParams({ url, mode });
  if (referer) params.set('referer', referer);
  return `/api/download?${params.toString()}`;
}

// 带重试的请求
async function fetchWithRetry(url: string, retries = 2): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
    if (attempt < retries) {
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw lastError || new Error('下载失败');
}

// 是否运行在 Capacitor 原生 App 内
export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  return Boolean(cap && cap.isNativePlatform && cap.isNativePlatform());
}

// Blob 转 Base64（供 Capacitor Filesystem 写入）
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(blob);
  });
}

// Uint8Array 转 Base64（分块处理，避免大数组爆栈；不用展开运算符，兼容 es5 target）
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const sub = bytes.subarray(i, i + CHUNK);
    binary += String.fromCharCode.apply(
      null,
      Array.prototype.slice.call(sub) as number[],
    );
  }
  return btoa(binary);
}

// 在 App / 网页中把 Blob 保存到本地。
// App 内：写到应用专属外部目录，成功返回文件信息（供分享/展示路径）。
// 写入失败时直接抛错——绝不再静默回退到网页 <a download> 点击，
// 那在 WebView 里什么都不会发生，只会让用户以为“点了下载没反应”。
// 网页端：走浏览器下载，返回 null。
async function saveBlobToDevice(
  blob: Blob,
  filename: string,
): Promise<SavedFile | null> {
  if (isNativeApp()) {
    const base64 = await blobToBase64(blob);
    try {
      await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: DOWNLOAD_DIRECTORY,
        recursive: true,
      });
    } catch (err) {
      console.error('App 内保存失败:', err);
      throw new Error('保存失败：App 无法写入存储，请检查存储空间后重试');
    }
    const uri = await getSavedFileUri(filename);
    return { filename, path: filename, uri };
  }

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
  return null;
}

// 下载 m3u8 视频：下载完整剧集的所有分片，转封装为 MP4 后保存
// （分片经服务端代理拉取，规避 CORS / 防盗链 / 混合内容限制）
// TS 分片经 mux.js 转封装为 fMP4（只换容器不重编码）；已是 MP4 的分片直接拼接。
// 6 并发下载 + 按序处理；支持 File System Access API 时边转边写磁盘，大文件不爆内存。
export async function downloadM3u8(
  m3u8Url: string,
  title: string,
  onProgress?: (done: number, total: number) => void,
): Promise<SavedFile | null> {
  const referer = getReferer(m3u8Url);

  // 1. 服务端解析播放列表，返回可下载的同源分片地址
  const listResponse = await fetch(
    getDownloadProxyUrl(m3u8Url, referer, 'segments'),
    { cache: 'no-store' },
  );
  if (!listResponse.ok) {
    const data = await listResponse.json().catch(() => ({}));
    throw new Error(
      (data && (data as any).error) ||
        `获取播放列表失败: HTTP ${listResponse.status}`,
    );
  }
  const data = (await listResponse.json()) as any;
  const segments: string[] = Array.isArray(data.segments) ? data.segments : [];
  if (segments.length === 0) {
    throw new Error('播放列表中没有找到分片');
  }
  const initSegmentUrl: string | null =
    typeof data.initSegment === 'string' ? data.initSegment : null;

  // AES-128 解密准备（EXT-X-KEY）：取回 key 并导入 WebCrypto
  // 无显式 IV 时按 HLS 规范用（媒体序号 + 分片序号）作 IV
  let decryptSegment:
    | ((buf: Uint8Array, index: number) => Promise<Uint8Array>)
    | null = null;
  const enc = (data as any).encryption as
    | { keyUrl: string; iv: string | null; mediaSequence: number }
    | null
    | undefined;
  if (enc && enc.keyUrl) {
    try {
      const keyBuffer = await (
        await fetchWithRetry(enc.keyUrl, 4)
      ).arrayBuffer();
      const cryptoKey = await crypto.subtle.importKey(
        'raw',
        keyBuffer,
        { name: 'AES-CBC' },
        false,
        ['decrypt'],
      );
      const explicitIv = enc.iv
        ? Uint8Array.from(
            enc.iv.match(/.{2}/g)!.map((h) => parseInt(h, 16)),
          )
        : null;
      decryptSegment = async (buf, index) => {
        let iv: Uint8Array;
        if (explicitIv) {
          iv = explicitIv;
        } else {
          iv = new Uint8Array(16);
          let seq = (enc.mediaSequence || 0) + index;
          for (let i = 15; i >= 0 && seq > 0; i--) {
            iv[i] = seq % 256;
            seq = Math.floor(seq / 256);
          }
        }
        const plain = await crypto.subtle.decrypt(
          { name: 'AES-CBC', iv: iv as Uint8Array<ArrayBuffer> },
          cryptoKey,
          buf as Uint8Array<ArrayBuffer>,
        );
        return new Uint8Array(plain);
      };
    } catch (err) {
      throw new Error('该视频为加密源，获取解密密钥失败，无法下载');
    }
  }

  // 拉取单个分片（带较强重试；加密源在此解密）
  const fetchSegmentBytes = async (index: number): Promise<Uint8Array> => {
    const response = await fetchWithRetry(segments[index], 4);
    const raw = new Uint8Array(await response.arrayBuffer());
    if (decryptSegment) {
      try {
        return await decryptSegment(raw, index);
      } catch (err) {
        throw new Error('分片解密失败：该视频源的加密方式不受支持');
      }
    }
    return raw;
  };

  const safeTitle = title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'video';
  const filename = `${safeTitle}.mp4`;
  const total = segments.length;

  // 2. 尝试流式落盘（Chrome / Edge）：边转边写，不占用大量内存
  const w = window as unknown as {
    showSaveFilePicker?: (opts: unknown) => Promise<{
      createWritable: () => Promise<{
        write: (data: Uint8Array) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };
  let writer: {
    write: (data: Uint8Array) => Promise<void>;
    close: () => Promise<void>;
  } | null = null;
  // App（Capacitor）内改为流式 appendFile 落盘：此前整集先拼成一个 Blob
  // 再转 Base64（内存里同时躺着原数据 + base64 两份），长剧集必然爆内存失败
  // 落盘目录必须是 Android 11+ 可写的目录（见 DOWNLOAD_DIRECTORY）。
  // 初始化失败时 writer 保持 null，后面回退到内存 Blob 方案，绝不静默丢数据。
  let nativeWriter = false;
  if (isNativeApp()) {
    try {
      await Filesystem.writeFile({
        path: filename,
        data: '',
        directory: DOWNLOAD_DIRECTORY,
        recursive: true,
      });
      nativeWriter = true;
      writer = {
        write: async (chunk: Uint8Array) => {
          await Filesystem.appendFile({
            path: filename,
            data: bytesToBase64(chunk),
            directory: DOWNLOAD_DIRECTORY,
          });
        },
        close: async () => {},
      };
    } catch (err) {
      writer = null; // 回退到内存 Blob 方案
      nativeWriter = false;
    }
  }
  if (!writer && typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: 'MP4 视频',
            accept: { 'video/mp4': ['.mp4'] },
          },
        ],
      });
      writer = await handle.createWritable();
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw new Error('已取消保存');
      }
      writer = null; // 回退到内存 Blob 方案
    }
  }

  // 写队列：保证落盘顺序（转封装回调是同步触发的，写入需串行）
  const memChunks: BlobPart[] = [];
  let writeChain: Promise<void> = Promise.resolve();
  const enqueueWrite = (chunk: Uint8Array): Promise<void> => {
    if (writer) {
      const w2 = writer;
      writeChain = writeChain.then(() => w2.write(chunk));
      return writeChain;
    }
    memChunks.push(chunk as Uint8Array<ArrayBuffer>);
    return Promise.resolve();
  };

  // 3. 下载首个分片（已解密），嗅探容器类型决定是否转封装
  const firstU8 = await fetchSegmentBytes(0);
  const converter = isMp4Data(firstU8) ? null : new TsToMp4Converter();
  if (converter) {
    converter.onData = (chunk) => {
      void enqueueWrite(chunk);
    };
  }
  onProgress?.(1, total);

  // fMP4 播放列表：先写入初始化段
  if (!converter && initSegmentUrl) {
    const initBuffer = await (
      await fetchWithRetry(initSegmentUrl)
    ).arrayBuffer();
    await enqueueWrite(new Uint8Array(initBuffer));
  }

  // 4. 并发下载剩余分片，按序号有序处理
  const CONCURRENCY = 6;
  const pending = new Map<number, Uint8Array>();
  let nextIndex = 1; // 首个分片已下载
  let writeIndex = 0;
  let done = 1;

  const handleSegment = async (index: number, buf: Uint8Array) => {
    if (converter) {
      converter.push(buf);
    } else {
      await enqueueWrite(buf);
    }
  };

  const flush = async () => {
    while (pending.has(writeIndex)) {
      const buf = pending.get(writeIndex) as Uint8Array;
      pending.delete(writeIndex);
      await handleSegment(writeIndex, buf);
      writeIndex++;
    }
  };

  // 首个分片先进入处理流水线
  await handleSegment(0, firstU8);
  writeIndex = 1;

  // 第一遍并发下载：单个分片失败先记下，不让整集陪葬
  const failedIndexes: number[] = [];
  const worker = async () => {
    for (;;) {
      const i = nextIndex++;
      if (i >= total) break;
      try {
        pending.set(i, await fetchSegmentBytes(i));
        done++;
        onProgress?.(done, total);
      } catch (err) {
        failedIndexes.push(i);
      }
      await flush();
    }
  };

  try {
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker()),
    );
    // 第二遍：低并发补下失败分片（多为瞬时限流/抖动，补下成功率很高）
    if (failedIndexes.length > 0) {
      const retryQueue = [...failedIndexes].sort((a, b) => a - b);
      const retryWorker = async () => {
        for (;;) {
          const i = retryQueue.shift();
          if (i === undefined) break;
          try {
            pending.set(i, await fetchSegmentBytes(i));
            done++;
            onProgress?.(done, total);
          } catch (err) {
            // 仍然失败：留给下方按 writeIndex 统一报缺口数
          }
          await flush();
        }
      };
      await Promise.all([retryWorker(), retryWorker()]);
    }
    await flush();
    if (writeIndex < total) {
      throw new Error(
        `仍有 ${total - writeIndex} 个分片下载失败，视频源不稳定，请稍后重试或切换视频源`,
      );
    }
    if (converter) {
      converter.flush();
      if (!converter.hasOutput) {
        throw new Error('转封装失败：该视频源可能使用了特殊编码');
      }
    }
    await writeChain;
  } catch (err) {
    try {
      await writer?.close();
    } catch {
      // 忽略
    }
    throw err;
  }

  if (writer) {
    await writer.close();
    // App 内流式落盘：文件已在设备上，返回文件信息供展示/分享
    if (nativeWriter) {
      const uri = await getSavedFileUri(filename);
      return { filename, path: filename, uri };
    }
    // 浏览器 File System Access：文件已由用户选好位置保存
    return null;
  }
  const blob = new Blob(memChunks, { type: 'video/mp4' });
  if (blob.size === 0) {
    throw new Error('下载结果为空');
  }
  return saveBlobToDevice(blob, filename);
}

// 经服务端代理下载单个文件（规避 CORS / 混合内容 / 防盗链）
export async function downloadFileViaProxy(
  url: string,
  title: string,
): Promise<SavedFile | null> {
  const referer = getReferer(url);
  const response = await fetchWithRetry(
    getDownloadProxyUrl(url, referer, 'raw'),
  );
  const contentType = response.headers.get('content-type') || '';
  const buffer = await response.arrayBuffer();
  const blob = new Blob([buffer], { type: contentType || 'video/mp4' });
  const ext = /mpegurl|apple/i.test(contentType) ? 'm3u8' : 'ts';
  return saveBlobToDevice(blob, `${title}.${ext}`);
}

// 普通视频直接下载（浏览器导航下载，不受 CORS 限制）
export async function downloadDirect(
  url: string,
  title: string,
): Promise<SavedFile | null> {
  const isMixed =
    typeof location !== 'undefined' &&
    location.protocol === 'https:' &&
    url.startsWith('http://');

  if (isNativeApp()) {
    // App 内（已开启 cleartext）：优先 fetch 直连保存。
    // 直连失败/源已失效时直接抛错，让界面明说原因并指引换源——
    // 绝不再回退到 <a download> 点击，那在 WebView 里什么都不会发生。
    let response: Response;
    try {
      response = await fetch(url);
    } catch (err) {
      throw new Error('下载失败：无法连接视频源，请检查网络或切换视频源');
    }
    if (!response.ok) {
      throw new Error(
        `视频源链接已失效（HTTP ${response.status}），请切换视频源后重试`,
      );
    }
    const buffer = await response.arrayBuffer();
    const contentType = response.headers.get('content-type') || '';
    const blob = new Blob([buffer], { type: contentType || 'video/mp4' });
    return saveBlobToDevice(blob, title);
  }

  // 混合内容（https 页面加载 http 资源）时走服务端代理
  if (isMixed) {
    return downloadFileViaProxy(url, title);
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = title;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return null;
}

export function isM3u8Url(url: string): boolean {
  return /\.m3u8?($|\?)/i.test(url);
}

// 录制当前正在播放的视频（直播下载）：通过 MediaRecorder 录制一段时间
export async function recordVideoElement(
  video: HTMLVideoElement,
  title: string,
  seconds = 30,
  onProgress?: (secondsLeft: number) => void,
): Promise<void> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('当前环境不支持录制');
  }
  const captureStream = (video as any).captureStream;
  if (typeof captureStream !== 'function') {
    throw new Error('当前环境不支持录制视频元素');
  }
  const stream: MediaStream = captureStream.call(video);
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  const mimeType =
    candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const recorder = new MediaRecorder(
    stream,
    mimeType ? ({ mimeType } as any) : undefined,
  );
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('录制失败'));
  });
  recorder.start(1000);
  const startTime = Date.now();
  const timer = window.setInterval(() => {
    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    onProgress?.(Math.max(0, seconds - elapsed));
    if (elapsed >= seconds) {
      window.clearInterval(timer);
      try {
        recorder.stop();
      } catch (err) {
        // 忽略
      }
    }
  }, 1000);
  await stopped;
  window.clearInterval(timer);
  const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
  const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
  if (blob.size === 0) {
    throw new Error('录制结果为空，请确认视频正在播放');
  }
  await saveBlobToDevice(blob, `${title}.${ext}`);
}

// 边下边存直播直链流（录制固定时长，适合 udp/ts/flv 等无限直播流）
export async function downloadLiveDirect(
  url: string,
  title: string,
  seconds = 30,
  onProgress?: (secondsLeft: number) => void,
  directUrl?: string,
): Promise<void> {
  const referer = getReferer(url);
  let response: Response | null = null;
  try {
    const res = await fetch(getDownloadProxyUrl(url, referer, 'raw'), {
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    response = res;
  } catch (err) {
    // 代理失败（如 Cloudflare 边缘无法访问国内源）时尝试直连原始地址
    if (directUrl) {
      const direct = await fetch(directUrl, { cache: 'no-store' });
      if (direct.ok) {
        response = direct;
      }
    }
    if (!response) {
      throw new Error(
        err instanceof Error ? err.message : '获取直播流失败',
      );
    }
  }
  if (!response.body) {
    throw new Error('获取直播流失败: 无响应内容');
  }
  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let bytes = 0;
  const startTime = Date.now();
  const maxBytes = 80 * 1024 * 1024;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      bytes += value.byteLength;
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      onProgress?.(Math.max(0, seconds - elapsed));
      if (elapsed >= seconds || bytes >= maxBytes) break;
    }
  } finally {
    try {
      await reader.cancel();
    } catch (err) {
      // 忽略
    }
  }
  const blob = new Blob(chunks, { type: 'video/mp2t' });
  if (blob.size === 0) {
    throw new Error('下载结果为空，请确认直播流可访问');
  }
  await saveBlobToDevice(blob, `${title}.ts`);
}

// ---- 可随时停止的录制（新 API） ----

// 直播流录制句柄：边录边写磁盘（支持时），stop() 触发保存
export interface LiveRecording {
  stop: () => Promise<void>;
  readonly bytes: number;
  readonly seconds: number;
}

// 开始录制直播流（经服务端代理，失败回退直连）。返回后即开始写入，
// 调用 stop() 结束并保存；浏览器支持 File System Access API 时流式落盘。
export async function startLiveRecording(
  url: string,
  title: string,
  opts: {
    onProgress?: (seconds: number, bytes: number) => void;
    directUrl?: string;
    maxBytes?: number;
  } = {},
): Promise<LiveRecording> {
  const referer = getReferer(url);
  let response: Response | null = null;
  try {
    const res = await fetch(getDownloadProxyUrl(url, referer, 'raw'), {
      cache: 'no-store',
    });
    if (res.ok) response = res;
  } catch (err) {
    // 忽略，走直连回退
  }
  if (!response && opts.directUrl) {
    try {
      const direct = await fetch(opts.directUrl, { cache: 'no-store' });
      if (direct.ok) response = direct;
    } catch (err) {
      // 忽略
    }
  }
  if (!response || !response.body) {
    throw new Error('获取直播流失败');
  }

  const safeTitle = title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'live';
  const filename = `${safeTitle}.mp4`;
  const maxBytes = opts.maxBytes ?? 800 * 1024 * 1024;

  const w = window as unknown as {
    showSaveFilePicker?: (opts: unknown) => Promise<{
      createWritable: () => Promise<{
        write: (data: Uint8Array) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };
  let writer: {
    write: (data: Uint8Array) => Promise<void>;
    close: () => Promise<void>;
  } | null = null;
  if (typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: 'MP4 视频',
            accept: { 'video/mp4': ['.mp4'] },
          },
        ],
      });
      writer = await handle.createWritable();
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw new Error('已取消保存');
      }
      writer = null;
    }
  }

  // 写队列：保证落盘顺序
  const memChunks: BlobPart[] = [];
  let writeChain: Promise<void> = Promise.resolve();
  const enqueueWrite = (chunk: Uint8Array): void => {
    if (writer) {
      const w2 = writer;
      writeChain = writeChain.then(() => w2.write(chunk));
    } else {
      memChunks.push(chunk as Uint8Array<ArrayBuffer>);
    }
  };

  // 嗅探首个数据块：TS 流则转封装为 MP4，否则原样保存
  let converter: TsToMp4Converter | null = null;
  let sniffed = false;
  const feedChunk = (value: Uint8Array) => {
    if (!sniffed) {
      sniffed = true;
      if (!isMp4Data(value)) {
        converter = new TsToMp4Converter();
        converter.onData = (chunk) => enqueueWrite(chunk);
      }
    }
    if (converter) {
      converter.push(value);
    } else {
      enqueueWrite(value);
    }
  };

  const reader = response.body.getReader();
  const startTime = Date.now();
  let bytes = 0;
  let stopped = false;

  const pump = (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done || stopped) break;
        if (value && value.byteLength > 0) {
          bytes += value.byteLength;
          feedChunk(value);
        }
        opts.onProgress?.(Math.floor((Date.now() - startTime) / 1000), bytes);
        if (bytes >= maxBytes) break;
      }
    } catch (err) {
      // 读取中断（用户停止或网络断开），按已录内容保存
    } finally {
      try {
        await reader.cancel();
      } catch (err) {
        // 忽略
      }
    }
  })();

  const stop = async () => {
    stopped = true;
    try {
      await reader.cancel();
    } catch (err) {
      // 忽略
    }
    await pump;
    if (converter) {
      converter.flush();
    }
    await writeChain;
    if (writer) {
      await writer.close();
      return;
    }
    const blob = new Blob(memChunks, { type: 'video/mp4' });
    if (blob.size === 0) {
      throw new Error('录制结果为空');
    }
    await saveBlobToDevice(blob, filename);
  };

  return {
    stop,
    get bytes() {
      return bytes;
    },
    get seconds() {
      return Math.floor((Date.now() - startTime) / 1000);
    },
  };
}

// 播放器画面录制句柄（MediaRecorder，可随时停止）
export interface ElementRecording {
  stop: () => Promise<void>;
}

export function startElementRecording(
  video: HTMLVideoElement,
  title: string,
  onProgress?: (seconds: number) => void,
): ElementRecording {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('当前环境不支持录制');
  }
  const captureStream = (video as any).captureStream;
  if (typeof captureStream !== 'function') {
    throw new Error('当前环境不支持录制视频元素');
  }
  const stream: MediaStream = captureStream.call(video);
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  const mimeType =
    candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const recorder = new MediaRecorder(
    stream,
    mimeType ? ({ mimeType } as any) : undefined,
  );
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };
  recorder.start(1000);

  const startTime = Date.now();
  const timer = window.setInterval(() => {
    onProgress?.(Math.floor((Date.now() - startTime) / 1000));
  }, 1000);

  let stopped = false;
  const stop = () =>
    new Promise<void>((resolve, reject) => {
      if (stopped) {
        resolve();
        return;
      }
      stopped = true;
      window.clearInterval(timer);
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
        if (blob.size === 0) {
          reject(new Error('录制结果为空，请确认视频正在播放'));
          return;
        }
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
        const safeTitle =
          title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'live';
        saveBlobToDevice(blob, `${safeTitle}.${ext}`)
          .then(() => resolve())
          .catch(reject);
      };
      recorder.onerror = () => reject(new Error('录制失败'));
      try {
        recorder.stop();
      } catch (err) {
        reject(err instanceof Error ? err : new Error('录制失败'));
      }
    });

  return { stop };
}
