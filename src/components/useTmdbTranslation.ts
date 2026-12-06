'use client';

import { useEffect, useState } from 'react';

import { useLanguage } from '@/contexts/LanguageContext';
import { translateWork, TmdbTranslation, TmdbWorkInput } from '@/lib/tmdb';

/**
 * 把一部作品的标题/简介翻成当前界面语言。
 * 中文语言、没填 TMDB Key、没匹配上、没翻译、请求失败时返回 null，
 * 调用方用 null 回落到原来的豆瓣中文。
 */
export function useTmdbTranslation(
  input: TmdbWorkInput | null,
): TmdbTranslation | null {
  const { language } = useLanguage();
  const [result, setResult] = useState<TmdbTranslation | null>(null);

  const title = input?.title ?? '';
  const year = input?.year ?? '';
  const type = input?.type ?? '';

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    if (!title) return;
    translateWork({ title, year, type }, language).then((r) => {
      if (!cancelled) setResult(r);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, year, type, language]);

  return result;
}
