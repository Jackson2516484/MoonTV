import { NextResponse } from 'next/server';

export const runtime = 'edge';

// 视频代理：视频源 CDN 会按地区屏蔽（实测对云端地区返回 403，
// 用户手机上也可能超时 / 被重置），浏览器直连不可靠。
// 播放器经 CustomHlsJsLoader 把所有 HLS 请求（manifest / 分片 / key）
// 都发到这里，由服务端代取，浏览器只和本站说话。
// 用法：/api/video-proxy?url=<URL-encoded 视频地址>
// 注意：本路由只解决“取得到数据”的问题；若源站连 Cloudflare
// 的出口 IP 也屏蔽，代理同样拿不到数据（上线后以实测为准）。

const MAX_BYTES = 500 * 1024 * 1024; // 单个响应超过 500MB 拒绝

function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (h === '0.0.0.0' || h === '::1' || h === '[::1]') return true;
  if (/^127\./.test(h)) return true;
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  const m = /^172\.(\d+)\./.exec(h);
  if (m) {
    const n = Number(m[1]);
    if (n >= 16 && n <= 31) return true;
  }
  return false;
}

function contentTypeFor(rawUrl: string, upstream: string | null): string {
  const lower = rawUrl.toLowerCase().split('?')[0].split('#')[0];
  if (lower.endsWith('.m3u8')) return 'application/vnd.apple.mpegurl';
  if (lower.endsWith('.ts')) return 'video/MP2T';
  if (lower.endsWith('.m4s')) return 'video/iso.segment';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.m4v')) return 'video/x-m4v';
  if (lower.endsWith('.key')) return 'application/octet-stream';
  if (upstream) return upstream;
  return 'application/octet-stream';
}

function isManifest(rawUrl: string): boolean {
  return rawUrl.toLowerCase().split('?')[0].split('#')[0].endsWith('.m3u8');
}

async function handleProxy(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const target = searchParams.get('url');

  if (!target) {
    return NextResponse.json({ error: 'Missing url' }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return NextResponse.json({ error: 'Invalid url' }, { status: 400 });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return NextResponse.json(
      { error: 'Only http(s) urls are allowed' },
      { status: 400 }
    );
  }
  if (isPrivateHost(parsed.hostname)) {
    return NextResponse.json({ error: 'Forbidden host' }, { status: 403 });
  }

  const isHead = request.method === 'HEAD';
  const range = request.headers.get('range');
  const referer = request.headers.get('referer');

  try {
    const upstream = await fetch(target, {
      method: isHead ? 'HEAD' : 'GET',
      headers: {
        // 把播放页的 Referer 带过去（站内地址），部分源站会校验
        ...(referer ? { Referer: referer } : {}),
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
        ...(range && !isHead ? { Range: range } : {}),
      },
      // 允许跟随源站跳转
      redirect: 'follow',
    });

    if (!upstream.ok) {
      // 把上游状态原样透传，播放器据此快速失败（不再空转重试）
      return NextResponse.json(
        { error: 'Upstream error: ' + upstream.status },
        { status: upstream.status }
      );
    }

    // 单个响应过大时拒绝（以 Content-Length 为准；无该头时直接流式转发）
    const len = upstream.headers.get('content-length');
    if (len && Number(len) > MAX_BYTES) {
      return NextResponse.json(
        { error: 'Response too large' },
        { status: 413 }
      );
    }

    if (!upstream.body && !isHead) {
      return NextResponse.json(
        { error: 'Upstream response has no body' },
        { status: 502 }
      );
    }

    const headers = new Headers();
    headers.set('Content-Type', contentTypeFor(target, upstream.headers.get('content-type')));
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Allow-Headers', '*');
    headers.set('Accept-Ranges', 'bytes');
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) headers.set('Content-Range', contentRange);
    if (len) headers.set('Content-Length', len);
    // manifest 每次都重新取；分片是不变文件，可缓存
    headers.set(
      'Cache-Control',
      isManifest(target) ? 'no-cache' : 'public, max-age=86400'
    );

    return new Response(isHead ? null : upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (error) {
    return NextResponse.json(
      { error: 'Error fetching video' },
      { status: 502 }
    );
  }
}

export async function GET(request: Request) {
  return handleProxy(request);
}

export async function HEAD(request: Request) {
  return handleProxy(request);
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    },
  });
}
