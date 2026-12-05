import type { I18n } from 'artplayer';

import ar from 'artplayer/i18n/ar';
import fr from 'artplayer/i18n/fr';
import zhTw from 'artplayer/i18n/zh-tw';

import type { Language } from './i18n';

/**
 * ArtPlayer 内置控件（播放/暂停、音量、全屏、设置、画中画等）的语言。
 * ArtPlayer 自带 zh-cn、英文是字典键本身（取不到时原样返回键名即英文），
 * zh-tw / ar / fr 用官方语言包；ja 官方没有语言包，这里自带一份翻译。
 */

// 日语翻译（ArtPlayer 官方无 ja 语言包）
const ja = {
  'Video Info': '動画情報',
  Close: '閉じる',
  'Video Load Failed': '読み込みに失敗しました',
  Volume: '音量',
  Play: '再生',
  Pause: '一時停止',
  Rate: '速度',
  Mute: 'ミュート',
  'Video Flip': '画面反転',
  Horizontal: '水平',
  Vertical: '垂直',
  Reconnect: '再接続',
  'Show Setting': '設定を表示',
  'Hide Setting': '設定を隠す',
  Screenshot: 'スクリーンショット',
  'Play Speed': '再生速度',
  'Aspect Ratio': 'アスペクト比',
  Default: 'デフォルト',
  Normal: '通常',
  Open: '開く',
  'Switch Video': '動画を切り替え',
  'Switch Subtitle': '字幕を切り替え',
  Fullscreen: '全画面',
  'Exit Fullscreen': '全画面を終了',
  'Web Fullscreen': 'ウェブ全画面',
  'Exit Web Fullscreen': 'ウェブ全画面を終了',
  'Mini Player': 'ミニプレイヤー',
  'PIP Mode': 'ピクチャーインピクチャー',
  'Exit PIP Mode': 'ピクチャーインピクチャーを終了',
  'PIP Not Supported': 'ピクチャーインピクチャーに対応していません',
  'Fullscreen Not Supported': '全画面に対応していません',
  'Subtitle Offset': '字幕オフセット',
  'Last Seen': '前回の続き',
  'Jump Play': 'ジャンプ再生',
  AirPlay: 'AirPlay',
  'AirPlay Not Available': 'AirPlay は利用できません',
};

/** 站内语言 -> ArtPlayer 的 lang 代码 */
export const ARTPLAYER_LANG_MAP: Record<Language, string> = {
  'zh-CN': 'zh-cn',
  'zh-TW': 'zh-tw',
  en: 'en',
  ja: 'ja',
  ar: 'ar',
  fr: 'fr',
};

/** 传给 ArtPlayer 构造函数的 i18n 字典（zh-cn 与 en 由 ArtPlayer 内置/键名 fallback 提供） */
export const ARTPLAYER_I18N: I18n = {
  'zh-tw': zhTw,
  ar,
  fr,
  ja,
};
