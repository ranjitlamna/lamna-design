import { env } from '../config/env.js';
import { logger } from '../logger.js';

export interface AiAssistRequest {
  action: 'sketch_to_walls' | 'auto_layout_kitchen' | 'auto_quote_draft';
  designId?: string;
  payload?: Record<string, unknown>;
  orgId: string;
  userId: string;
}

export interface AiAssistResponse {
  ok: boolean;
  action: string;
  message: string;
  data?: Record<string, unknown>;
}

/**
 * Proxy Design AI assist to the LamnaPlus LLM abstraction (server-to-server).
 */
export async function proxyAiAssistToPlus(req: AiAssistRequest): Promise<AiAssistResponse | null> {
  const secret = env.LAMNAPLUS_WEBHOOK_SECRET?.trim();
  if (!secret) return null;

  const base = env.LAMNAPLUS_API_URL.replace(/\/$/, '');
  const url = `${base}/internal/lamna-design/ai/assist`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
        'X-Lamna-Org-Id': req.orgId,
        'X-Lamna-User-Id': req.userId,
      },
      body: JSON.stringify({
        action: req.action,
        designId: req.designId,
        payload: req.payload,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      logger.warn({ status: res.status, text: text.slice(0, 200) }, 'plus ai assist proxy failed');
      return null;
    }
    return (await res.json()) as AiAssistResponse;
  } catch (err) {
    logger.warn({ err }, 'plus ai assist proxy threw');
    return null;
  }
}
