/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

'use client';

import { Bot, RefreshCw, Sparkles, ThumbsUp } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { getLocalAISettings } from '@/lib/ai.settings';
import { useLanguage } from '@/contexts/LanguageContext';
import MarkdownText from '@/components/MarkdownText';
import { GlassButton, GlassCard } from '@/components/liquid-glass';

interface AIComment {
  id: string;
  userName: string;
  userAvatar: string;
  rating: number | null;
  content: string;
  time: string;
  votes: number;
  isAiGenerated: true;
}

interface AICommentsProps {
  movieName: string;
  movieInfo?: string;
}

export default function AIComments({ movieName, movieInfo }: AICommentsProps) {
  const { t } = useLanguage();
  const [comments, setComments] = useState<AIComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasStartedLoading, setHasStartedLoading] = useState(false);
  // 本地点赞（只存在当前页面，不上传）
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

  const toggleLike = (id: string) => {
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const fetchComments = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams({
        name: movieName,
        count: '10',
        _t: Date.now().toString(),
      });
      if (movieInfo) params.append('info', movieInfo);

      const aiSettings = getLocalAISettings();
      if (aiSettings?.enabled) {
        params.append('aiKey', aiSettings.apiKey);
        params.append('aiBase', aiSettings.baseURL);
        params.append('aiModel', aiSettings.model);
      }

      const response = await fetch(`/api/ai-comments?${params.toString()}`, {
        cache: 'no-store',
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as any;
        throw new Error(data.error || t('aiCommentsFailed'));
      }

      const data = (await response.json()) as any;
      setComments(Array.isArray(data.comments) ? data.comments : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('aiCommentsFailed'));
    } finally {
      setLoading(false);
    }
  }, [movieName, movieInfo]);

  useEffect(() => {
    setHasStartedLoading(false);
    setComments([]);
    setLoading(false);
    setError(null);
    setLikedIds(new Set());
  }, [movieName]);

  const startLoading = () => {
    setHasStartedLoading(true);
    fetchComments();
  };

  const renderStars = (rating: number | null) => {
    if (rating === null) return null;
    return (
      <div className='flex items-center gap-0.5'>
        {[1, 2, 3, 4, 5].map((star) => (
          <svg
            key={star}
            className='w-4 h-4'
            fill={star <= rating ? '#f59e0b' : '#d1d5db'}
            viewBox='0 0 24 24'
          >
            <path d='M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z' />
          </svg>
        ))}
      </div>
    );
  };

  if (!hasStartedLoading) {
    return (
      <GlassCard className='flex flex-col items-center justify-center px-6 py-10'>
        <span className='mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-purple-500/15 text-purple-500'>
          <Sparkles className='h-6 w-6' />
        </span>
        <p className='text-center font-medium text-gray-700 dark:text-gray-200'>
          {t('generateComments')}
        </p>
        <p className='mt-1.5 text-center text-xs text-gray-400 dark:text-gray-500'>
          {t('aiCommentsSourceHint')}
        </p>
        <GlassButton
          onClick={startLoading}
          material='tinted'
          className='mt-5 bg-purple-500 text-white'
          icon={<Bot />}
        >
          {t('generateComments')}
        </GlassButton>
      </GlassCard>
    );
  }

  if (loading && comments.length === 0) {
    return (
      <GlassCard className='flex flex-col items-center justify-center px-6 py-10'>
        <div className='mb-3 h-8 w-8 animate-spin rounded-full border-b-2 border-purple-500'></div>
        <span className='text-gray-600 dark:text-gray-400'>
          {t('aiGeneratingComments')}
        </span>
        <span className='mt-1.5 text-xs text-gray-500'>{t('aiGeneratingHint')}</span>
      </GlassCard>
    );
  }

  if (error && comments.length === 0) {
    return (
      <GlassCard className='flex flex-col items-center justify-center px-6 py-10'>
        <div className='mb-2 text-3xl'>😕</div>
        <p className='mb-1 text-gray-600 dark:text-gray-400'>{error}</p>
        <GlassButton
          onClick={startLoading}
          material='tinted'
          className='mt-2 bg-purple-500 text-white'
        >
          {t('cancel')} / {t('retry')}
        </GlassButton>
      </GlassCard>
    );
  }

  return (
    <div className='space-y-4'>
      <div className='flex items-center justify-between'>
        <div className='text-sm text-gray-600 dark:text-gray-400'>
          {t('aiCommentsGenerated').replace('{count}', String(comments.length))}
        </div>
        <GlassButton
          size='sm'
          onClick={fetchComments}
          disabled={loading}
          icon={<RefreshCw className={loading ? 'animate-spin' : ''} />}
          className='text-purple-600 dark:text-purple-300'
        >
          {loading ? t('aiGenerating') : t('aiRegenerate')}
        </GlassButton>
      </div>

      <div className='space-y-3'>
        {comments.map((comment) => {
          const liked = likedIds.has(comment.id);
          return (
            <GlassCard key={comment.id} className='p-4'>
              <div className='mb-3 flex items-start gap-3'>
                <div className='flex-shrink-0'>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={comment.userAvatar}
                    alt={comment.userName}
                    className='h-10 w-10 rounded-full border border-black/5 dark:border-white/10'
                  />
                </div>
                <div className='min-w-0 flex-1'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='font-medium text-gray-900 dark:text-white'>
                      {comment.userName}
                    </span>
                    {renderStars(comment.rating)}
                    <span className='inline-flex items-center gap-1 rounded-full bg-purple-500/15 px-2 py-0.5 text-xs text-purple-700 dark:text-purple-300'>
                      <Bot className='h-3 w-3' />
                      {t('aiGenerated')}
                    </span>
                  </div>
                  <div className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                    {comment.time}
                  </div>
                </div>
                <GlassButton
                  size='sm'
                  onClick={() => toggleLike(comment.id)}
                  aria-label={liked ? t('unlike') : t('like')}
                  aria-pressed={liked}
                  material={liked ? 'tinted' : 'clear'}
                  className={`shrink-0 text-xs ${
                    liked
                      ? 'bg-green-500/15 text-green-700 dark:text-green-300'
                      : 'text-gray-500 dark:text-gray-400'
                  }`}
                  icon={
                    <ThumbsUp
                      className='h-3.5 w-3.5'
                      fill={liked ? 'currentColor' : 'none'}
                    />
                  }
                >
                  <span>{comment.votes + (liked ? 1 : 0)}</span>
                </GlassButton>
              </div>
              <div className='leading-relaxed text-gray-700 dark:text-gray-300'>
                <MarkdownText text={comment.content} />
              </div>
            </GlassCard>
          );
        })}
      </div>

      <div className='py-2 text-center text-xs text-gray-500 dark:text-gray-400'>
        {t('aiCommentsDisclaimer')}
      </div>
    </div>
  );
}
