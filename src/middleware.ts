import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const SCANNER_PATHS = [
  '.env',
  'wp-config',
  '.htaccess',
  'schema.prisma',
  '.git/',
  'composer.json',
  'site.yml',
  '.env.backup',
  '.env.development',
];

/** 扫描探测路径是否命中：只匹配文件名/路径段，不拦正常影视路径。 */
function isScannerPath(path: string): boolean {
  const lower = path.toLowerCase();
  if (lower.includes('/.git/') || lower.endsWith('/.git')) return true;
  return SCANNER_PATHS.some((p) => lower.includes(p));
}

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // 0. 拦截扫描探测：.env / wp-config / .htaccess / schema.prisma / .git 等
  //    之前这类请求全部走到 404、占了约 17% 的边缘请求（见 2026-11-29 流量分析），
  //    在代码层直接 403 比在 Cloudflare 上加 zone 级 WAF 更可靠——
  //    tv.zhiwei1124.indevs.in 的 zone 不在这个 Cloudflare 账号里，
  //    moontv-evz.pages.dev 又在 Cloudflare 自己的 zone 里，都加不了 WAF 规则。
  //    注意：/oauth/token 不在这里，它可能是站内自己的登录/OAuth 路由。
  if (isScannerPath(path)) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  // 1. 处理 API CORS
  if (path.startsWith('/api')) {
    if (request.method === 'OPTIONS') {
      return new NextResponse(null, {
        status: 200,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Max-Age': '86400',
        },
      });
    }
    const response = NextResponse.next();
    response.headers.set('Access-Control-Allow-Origin', '*');
    response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    return response;
  }

  // 2. 彻底移除所有身份验证重定向逻辑
  // 以前这里会检查 cookie 并重定向到 /login，现在直接放行所有请求
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
