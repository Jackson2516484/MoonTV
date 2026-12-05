/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console */

'use client';

import {
  Bot,
  ImagePlus,
  Loader2,
  MessageSquareText,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { getLocalAISettings } from '@/lib/ai.settings';
import { useLanguage } from '@/contexts/LanguageContext';
import MarkdownText from '@/components/MarkdownText';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  /** 用户附带的图片（data URL），只在当条消息里展示，不进历史记录 */
  image?: string;
}

interface AIChatPanelProps {
  isOpen: boolean;
  onClose: () => void;
  context?: {
    title?: string;
    year?: string;
    desc?: string;
    source_name?: string;
  };
  welcomeMessage?: string;
}

/** 图片先在本地压缩到最长边 1024px、JPEG 0.85 再发：省流量，模型也够看清 */
const processImageFile = (
  file: File,
  t: (key: string) => string,
): Promise<string> => {
  return new Promise((resolve, reject) => {
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error(t('aiImageTooLarge')));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(t('aiImageReadFailed')));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(t('aiImageFormatUnsupported')));
      img.onload = () => {
        const maxSide = 1024;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error(t('aiImageProcessFailed')));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
};

export default function AIChatPanel({
  isOpen,
  onClose,
  context,
  welcomeMessage,
}: AIChatPanelProps) {
  const { t } = useLanguage();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  // 多模型：从服务商拉到的可用模型列表，选哪个就用哪个搜
  const [models, setModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const defaultWelcome =
    welcomeMessage ||
    (context?.title
      ? t('aiWelcomeWatching').replace('{title}', context.title)
      : t('aiWelcomeDefault'));

  // 初始化欢迎消息 + 拉取可用模型列表
  useEffect(() => {
    if (isOpen) {
      setMessages([{ role: 'assistant', content: defaultWelcome }]);
      setError(null);
      setPendingImage(null);
      setTimeout(() => inputRef.current?.focus(), 100);

      const loadModels = async () => {
        try {
          const aiSettings = getLocalAISettings();
          const params = new URLSearchParams();
          if (aiSettings?.enabled) {
            params.append('aiKey', aiSettings.apiKey);
            params.append('aiBase', aiSettings.baseURL);
            params.append('aiModel', aiSettings.model);
          }
          const res = await fetch(`/api/ai/models?${params.toString()}`);
          if (!res.ok) return;
          const data = await res.json();
          const list: string[] = Array.isArray(data.models)
            ? data.models
            : [];
          setModels(list);
          const preferred = aiSettings?.model || '';
          setSelectedModel(
            list.includes(preferred) ? preferred : list[0] || null,
          );
        } catch (err) {
          // 拉不到模型列表就不显示切换器，仍按默认模型走
        }
      };
      loadModels();
    }
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  if (!isOpen) return null;

  const handlePickImage = async (file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await processImageFile(file, t);
      setPendingImage(dataUrl);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('aiImageProcessFailed'));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSendMessage = async (text?: string) => {
    const content = (text ?? input).trim();
    // 纯发图也可以：没文字就用默认识图文案
    const sendText =
      content || (pendingImage ? t('aiIdentifyImagePrompt') : '');
    if ((!sendText && !pendingImage) || streaming) return;

    const image = pendingImage || undefined;
    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: 'user', content: sendText, image },
    ];
    setMessages(nextMessages);
    setInput('');
    setPendingImage(null);
    setError(null);
    setStreaming(true);

    try {
      const aiSettings = getLocalAISettings();
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: sendText,
          image,
          context,
          // 历史只发文本，不带图片，省流量
          history: messages
            .slice(1)
            .map((m) => ({ role: m.role, content: m.content })),
          // 多模型：用面板里选中的模型覆盖默认模型
          aiSettings: aiSettings?.enabled
            ? { ...aiSettings, model: selectedModel || aiSettings.model }
            : undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t('aiRequestFailed'));
      }

      const contentType = res.headers.get('content-type') || '';
      let assistantText = '';

      if (contentType.includes('text/event-stream')) {
        // SSE 流式
        setMessages([...nextMessages, { role: 'assistant', content: '' }]);

        const reader = res.body?.getReader();
        if (!reader) throw new Error(t('aiStreamReadFailed'));

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const data = line.slice(6).trim();
            if (!data || data === '[DONE]') continue;
            try {
              const json = JSON.parse(data);
              if (typeof json.content === 'string') {
                assistantText = json.content;
                setMessages([
                  ...nextMessages,
                  { role: 'assistant', content: assistantText },
                ]);
              }
            } catch (err) {
              // 忽略
            }
          }
        }
      } else {
        const data = await res.json();
        assistantText = data.content || '';
        setMessages([
          ...nextMessages,
          { role: 'assistant', content: assistantText },
        ]);
      }

      if (!assistantText.trim()) {
        setMessages([
          ...nextMessages,
          { role: 'assistant', content: t('aiEmptyResponse') },
        ]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('aiRequestFailed'));
      setMessages((prev) =>
        prev.filter((m) => m.role === 'user' || m.content !== ''),
      );
    } finally {
      setStreaming(false);
    }
  };

  const handleClear = () => {
    setMessages([{ role: 'assistant', content: defaultWelcome }]);
    setPendingImage(null);
  };

  // 四个功能入口：搜片 / 识图 / 影评 / 推荐
  const functionChips = [
    {
      key: 'search',
      label: t('aiChipSearch'),
      icon: Search,
      action: () => handleSendMessage(t('aiPromptTopSuspense')),
    },
    {
      key: 'vision',
      label: t('aiChipVision'),
      icon: ImagePlus,
      action: () => fileRef.current?.click(),
    },
    {
      key: 'review',
      label: t('aiChipReview'),
      icon: MessageSquareText,
      action: () =>
        handleSendMessage(
          context?.title
            ? t('aiPromptReviewTitle').replace('{title}', context.title)
            : t('aiPromptReviewGeneral'),
        ),
    },
    {
      key: 'recommend',
      label: t('aiChipRecommend'),
      icon: Sparkles,
      action: () => handleSendMessage(t('aiPromptRecommend')),
    },
  ];

  const panel = (
    <div className='fixed inset-0 z-[12000] flex flex-col bg-[#e3f1d2] dark:bg-[#223522]'>
      {/* 头部：玻璃顶栏 */}
      <div className='liquid-glass-strong flex items-center justify-between px-4 py-3'>
        <div className='flex items-center gap-2.5 min-w-0'>
          <div className='flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-purple-500 shadow-md'>
            <Bot size={17} className='text-white' />
          </div>
          <div className='min-w-0'>
            <h3 className='text-sm font-semibold text-gray-900 dark:text-white'>
              {t('aiAsk')}
            </h3>
            {context?.title && (
              <p className='truncate text-xs text-gray-500 dark:text-gray-400 max-w-[60vw]'>
                {context.title}
              </p>
            )}
          </div>
        </div>
        <div className='flex items-center gap-1.5'>
          <button
            onClick={handleClear}
            className='glass-icon-btn liquid-glass'
            title={t('aiClearChat')}
          >
            <Trash2 size={17} className='text-gray-600 dark:text-gray-300' />
          </button>
          <button onClick={onClose} className='glass-icon-btn liquid-glass'>
            <X size={19} className='text-gray-600 dark:text-gray-300' />
          </button>
        </div>
      </div>

      {/* 消息区 */}
      <div className='flex-1 overflow-y-auto px-4 py-4 space-y-4'>
        {messages.map((message, index) => (
          <div
            key={index}
            className={`flex gap-2.5 ${
              message.role === 'user' ? 'justify-end' : 'justify-start'
            }`}
          >
            {message.role === 'assistant' && (
              <div className='flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-purple-500 shadow-md'>
                <Bot size={15} className='text-white' />
              </div>
            )}
            <div
              className={`max-w-[80%] rounded-[20px] px-4 py-2.5 text-sm leading-relaxed ${
                message.role === 'user'
                  ? 'bg-green-600 text-white shadow-md whitespace-pre-wrap'
                  : 'liquid-glass text-gray-800 dark:text-gray-200'
              }`}
            >
              {message.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={message.image}
                  alt={t('aiAltUserImage')}
                  className='mb-2 max-w-[200px] rounded-xl'
                />
              )}
              {message.role === 'assistant' ? (
                <MarkdownText text={message.content} />
              ) : (
                message.content
              )}
            </div>
          </div>
        ))}

        {streaming && (
          <div className='flex justify-start'>
            <div className='flex max-w-[80%] gap-2.5'>
              <div className='flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-purple-500 shadow-md'>
                <Bot size={15} className='text-white' />
              </div>
              <div className='liquid-glass flex items-center gap-2 rounded-[20px] px-4 py-2.5'>
                <Loader2 size={15} className='animate-spin text-gray-500' />
                <span className='text-sm text-gray-500 dark:text-gray-400'>
                  {t('aiThinking')}
                </span>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className='text-sm text-red-600 dark:text-red-400 text-center'>
            {error}
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* 输入区 */}
      <div className='px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-1'>
        {/* 模型切换：拉到多个模型才显示，选哪个就用哪个搜 */}
        {models.length > 1 && (
          <div className='mb-2 flex items-center gap-2 overflow-x-auto pb-1'>
            <span className='shrink-0 text-xs text-gray-500 dark:text-gray-400'>
              {t('aiModelLabel')}
            </span>
            {models.map((model) => (
              <button
                key={model}
                onClick={() => setSelectedModel(model)}
                title={model}
                className={`glass-page-chip liquid-glass flex shrink-0 !min-h-[30px] !px-2.5 !py-1 !text-[11px] ${
                  selectedModel === model
                    ? 'glass-page-chip--active'
                    : 'text-gray-700 dark:text-gray-200'
                }`}
              >
                <span className='max-w-[120px] truncate'>{model}</span>
              </button>
            ))}
          </div>
        )}

        {/* 功能入口：只在开场时出现 */}
        {messages.length === 1 && !streaming && (
          <div className='mb-3 flex gap-2 overflow-x-auto pb-1'>
            {functionChips.map((chip) => (
              <button
                key={chip.key}
                onClick={chip.action}
                className='glass-page-chip liquid-glass flex shrink-0 items-center gap-1.5 !min-h-[36px] text-gray-700 dark:text-gray-200'
              >
                <chip.icon className='h-3.5 w-3.5 text-purple-500' />
                {chip.label}
              </button>
            ))}
            {context?.title && (
              <button
                onClick={() =>
                  handleSendMessage(
                    t('aiPromptStory').replace('{title}', context?.title ?? ''),
                  )
                }
                className='glass-page-chip liquid-glass flex shrink-0 items-center gap-1.5 !min-h-[36px] text-gray-700 dark:text-gray-200'
              >
                {t('aiChipStory')}
              </button>
            )}
          </div>
        )}

        {/* 待发送的图片预览 */}
        {pendingImage && (
          <div className='relative mb-2 inline-block'>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pendingImage}
              alt={t('aiAltPendingImage')}
              className='h-16 w-16 rounded-xl border border-black/10 object-cover dark:border-white/15'
            />
            <button
              onClick={() => setPendingImage(null)}
              aria-label={t('aiRemoveImage')}
              className='absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-gray-900/80 text-white'
            >
              <X size={12} />
            </button>
          </div>
        )}

        <div className='liquid-glass flex items-end gap-1.5 rounded-[24px] p-1.5'>
          <input
            ref={fileRef}
            type='file'
            accept='image/*'
            className='hidden'
            onChange={(e) => handlePickImage(e.target.files?.[0])}
          />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={streaming}
            aria-label={t('aiSendImageIdentify')}
            title={t('aiSendImageIdentify')}
            className='glass-icon-btn liquid-glass !h-11 !w-11 shrink-0'
          >
            <ImagePlus size={19} className='text-gray-600 dark:text-gray-300' />
          </button>
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            placeholder={pendingImage ? t('aiImageCaptionHint') : t('aiAsk')}
            disabled={streaming}
            rows={1}
            className='flex-1 resize-none bg-transparent px-2 py-3 text-sm text-gray-900 placeholder-gray-400 focus:outline-none disabled:opacity-50 dark:text-white'
            style={{ minHeight: '44px', maxHeight: '120px' }}
            onInput={(e) => {
              const target = e.target as HTMLTextAreaElement;
              target.style.height = 'auto';
              target.style.height = `${Math.min(target.scrollHeight, 120)}px`;
            }}
          />
          <button
            onClick={() => handleSendMessage()}
            disabled={(!input.trim() && !pendingImage) || streaming}
            aria-label={t('aiSend')}
            className='flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-purple-500 text-white shadow-md hover:bg-purple-600 disabled:opacity-50 transition-colors'
          >
            {streaming ? (
              <Loader2 size={19} className='animate-spin' />
            ) : (
              <Send size={19} />
            )}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof window !== 'undefined'
    ? createPortal(panel, document.body)
    : null;
}
