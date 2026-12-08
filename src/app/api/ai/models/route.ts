/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { AIConfig } from '@/lib/admin.types';
import { detectAIFormat, getEffectiveAIConfig } from '@/lib/ai';

export const runtime = 'edge';

/**
 * GET /api/ai/models
 * 从用户配置的 AI 服务商拉取可用模型列表（多模型搜索用）：
 * - OpenAI 兼容接口：GET {baseURL}/models
 * - Gemini 原生接口：GET {baseURL}/v1beta/models?key=...
 * 优先用客户端自定义设置（头像菜单里配的），没有就回退服务端配置。
 */
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const clientKey = searchParams.get('aiKey');
    const clientBase = searchParams.get('aiBase');

    let apiKey = '';
    let baseURL = '';
    if (clientKey && clientBase) {
      apiKey = clientKey;
      baseURL = clientBase;
    } else {
      const aiConfig: AIConfig | null = await getEffectiveAIConfig();
      if (!aiConfig) {
        return NextResponse.json(
          { models: [], error: 'AI功能未启用' },
          { status: 403 },
        );
      }
      apiKey = aiConfig.CustomApiKey;
      baseURL = aiConfig.CustomBaseURL;
    }

    const format = detectAIFormat(baseURL);
    const base = baseURL.replace(/\/+$/, '');

    if (format === 'gemini') {
      const withV1beta = /\/v1beta$/i.test(base) ? base : `${base}/v1beta`;
      const res = await fetch(
        `${withV1beta}/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
      );
      if (!res.ok) {
        return NextResponse.json(
          { models: [], error: '获取模型列表失败' },
          { status: 502 },
        );
      }
      const data = (await res.json()) as any;
      const models = Array.isArray(data.models)
        ? Array.from(
            new Set(
              data.models
                .map((m: any) =>
                  String(m?.name || '').replace(/^models\//, ''),
                )
                // 只留能对话生成的模型（去掉 embedding / 图像等专用模型）
                .filter((name: string) =>
                  /gemini|gemma/i.test(name),
                ),
            ),
          )
        : [];
      return NextResponse.json({ models, format });
    }

    const res = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) {
      return NextResponse.json(
        { models: [], error: '获取模型列表失败' },
        { status: 502 },
      );
    }
    const data = (await res.json()) as any;
    const models = Array.isArray(data.data)
      ? Array.from(
          new Set(
            data.data
              .map((m: any) => String(m?.id || ''))
              .filter(Boolean),
          ),
        )
      : [];
    return NextResponse.json({ models, format });
  } catch (error) {
    console.error('获取AI模型列表失败:', error);
    return NextResponse.json(
      { models: [], error: '获取模型列表失败' },
      { status: 502 },
    );
  }
}
