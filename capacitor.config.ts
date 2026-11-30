import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.wangzhiwei05.moontv',
  appName: 'MoonTv',
  webDir: 'out',
  server: {
    // APK 直接加载线上最新版（Cloudflare 自动部署后，App 打开就是最新版，
    // 不用重新打包）；无网络时主页面加载失败会自动跳到本地离线页。
    url: 'https://moontv-evz.pages.dev/',
    // 本地离线页（out/offline.html，随 App 打包，不用联网就能显示）：
    // 无网络 / 服务端 5xx 时 WebView 跳到它，而不是弹浏览器报错页。
    errorPath: 'offline.html',
    // Android 允许 http 明文流量：直播/下载国内 http 源时可直接访问
    cleartext: true,
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK'
    }
  }
};

export default config;