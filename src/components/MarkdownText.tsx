/* eslint-disable react/no-array-index-key */
'use client';

import { useMemo } from 'react';

/**
 * 轻量安全的 Markdown 渲染器（不引新依赖，不用 dangerouslySetInnerHTML）：
 * 支持标题、粗体、斜体、行内代码、链接、无序/有序列表、代码块、段落。
 * 只用于渲染 AI 返回的文本，用户自己输入的内容仍按纯文本显示。
 */

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const pattern =
    /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\))/g;
  const parts = text.split(pattern);
  return parts.map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (!part) return null;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className='rounded bg-black/[0.07] px-1 py-0.5 text-[0.85em] dark:bg-white/[0.12]'
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const link = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      return (
        <a
          key={key}
          href={link[2]}
          target='_blank'
          rel='noreferrer'
          className='text-green-700 underline dark:text-green-300'
        >
          {link[1]}
        </a>
      );
    }
    return <span key={key}>{part}</span>;
  });
}

function renderMarkdown(text: string): React.ReactNode[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 代码块
    if (line.trim().startsWith('```')) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1; // 跳过结束的 ```
      blocks.push(
        <pre
          key={key++}
          className='overflow-x-auto rounded-xl bg-black/[0.06] p-3 text-[0.85em] dark:bg-white/[0.08]'
        >
          <code>{code.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // 标题（聊天里字号收小一档）
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const Tag = level === 1 ? 'h3' : level === 2 ? 'h4' : 'h5';
      blocks.push(
        <Tag
          key={key++}
          className='mt-1 text-[1.05em] font-semibold leading-snug'
        >
          {renderInline(heading[2], `h${key}`)}
        </Tag>,
      );
      i += 1;
      continue;
    }

    // 无序列表
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={key++} className='list-disc space-y-1 pl-5'>
          {items.map((item, j) => (
            <li key={j}>{renderInline(item, `ul${key}-${j}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // 有序列表
    if (/^\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={key++} className='list-decimal space-y-1 pl-5'>
          {items.map((item, j) => (
            <li key={j}>{renderInline(item, `ol${key}-${j}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // 段落：连续的普通行，行内换行保留
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^[-*]\s+/.test(lines[i]) &&
      !/^\d+[.)]\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith('```')
    ) {
      para.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={key++}>
        {para.map((paraLine, j) => (
          <span key={j}>
            {j > 0 && <br />}
            {renderInline(paraLine, `p${key}-${j}`)}
          </span>
        ))}
      </p>,
    );
  }

  return blocks;
}

export default function MarkdownText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const nodes = useMemo(() => renderMarkdown(text), [text]);
  return <div className={`space-y-2 ${className || ''}`}>{nodes}</div>;
}
