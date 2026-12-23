import type { Conversation } from '../types.ts';

function extractKeywords(text: string): Set<string> {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'what', 'when',
    'where', 'which', 'about', 'into', 'your', 'just', 'like', 'been', 'will',
    'more', 'also', 'some', 'tell', 'give', 'make', 'know', 'said', 'were',
    'does', 'how', 'why', 'can', 'you', 'are', 'was', 'not', 'but', 'our',
    'previous', 'before', 'remember', 'earlier', 'conversation', 'chat', 'talked',
  ]);
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stop.has(w));
  return new Set(words);
}

function compactText(input: string, maxChars: number): string {
  const clean = input.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1).trimEnd()}…`;
}

function sourceLabel(conv: Conversation): string {
  if (conv.source === 'chatgpt') return 'ChatGPT';
  if (conv.source === 'gemini') return 'Gemini';
  if (conv.source === 'claude') return 'Claude';
  if (conv.source === 'custom') return 'Imported';
  return conv.kind === 'voice' ? 'RAM Voice' : 'RAM Chat';
}

/**
 * Summarizes prior saved RAM, ChatGPT, Gemini, and Claude conversations so RAM
 * remembers details across all histories even inside a brand-new session.
 *
 * Uses recency + lightweight keyword & source matching against the latest prompt
 * so both recent turns and older topic-relevant conversations stay accessible
 * without bloating latency or token usage.
 */
export function buildPreviousConversationsContext(
  conversations: Conversation[],
  excludeConversationId: string | null,
  queryHint = '',
  maxTotalChars = 6000
): string {
  const candidates = conversations.filter(
    (c) => c.id !== excludeConversationId && c.messages.some((m) => !m.error && m.content.trim())
  );
  if (candidates.length === 0) return '';

  const nowMs = Date.now();
  const qLower = queryHint.toLowerCase();
  const queryWords = extractKeywords(queryHint);

  const wantsChatGPT = /\bchatgpt\b|\bopenai\b|\bgpt\b/.test(qLower);
  const wantsGemini = /\bgemini\b|\bbard\b/.test(qLower);
  const wantsClaude = /\bclaude\b|\banthropic\b|\bcloud\b/.test(qLower);

  const scored = candidates.map((conv) => {
    const ageHours = Math.max(0, (nowMs - new Date(conv.updatedAt).getTime()) / 3600000);
    const recencyScore = Math.max(0, 100 - ageHours * 0.25);

    let sourceBoost = 0;
    if (wantsChatGPT && conv.source === 'chatgpt') sourceBoost += 65;
    if (wantsGemini && conv.source === 'gemini') sourceBoost += 65;
    if (wantsClaude && conv.source === 'claude') sourceBoost += 65;

    let keywordScore = 0;
    if (queryWords.size > 0) {
      const haystack = `${conv.title} ${conv.messages
        .slice(0, 20)
        .map((m) => m.content)
        .join(' ')}`.toLowerCase();
      queryWords.forEach((word) => {
        if (haystack.includes(word)) keywordScore += 20;
      });
    }

    return {
      conv,
      score: recencyScore + sourceBoost + keywordScore,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const blocks: string[] = [];
  let usedChars = 0;

  for (const { conv } of scored.slice(0, 16)) {
    const label = sourceLabel(conv);
    const dateLabel = new Date(conv.updatedAt).toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
    });

    const usable = conv.messages.filter((m) => !m.error && m.content.trim());
    const selectedMsgs =
      usable.length <= 8 ? usable : [...usable.slice(0, 3), ...usable.slice(-5)];

    const assistantName =
      conv.source === 'chatgpt'
        ? 'ChatGPT'
        : conv.source === 'gemini'
        ? 'Gemini'
        : conv.source === 'claude'
        ? 'Claude'
        : conv.source === 'custom'
        ? 'Assistant'
        : 'RAM';

    const lines = selectedMsgs.map((m) => {
      const speaker = m.role === 'user' ? 'User' : assistantName;
      const limit = m.role === 'user' ? 220 : 280;
      return `  ${speaker}: ${compactText(m.content, limit)}`;
    });

    const block = `[${label} · ${dateLabel}] ${compactText(conv.title, 70)}\n${lines.join('\n')}`;
    if (usedChars + block.length > maxTotalChars && blocks.length > 0) {
      continue;
    }
    blocks.push(block);
    usedChars += block.length + 2;
    if (usedChars >= maxTotalChars) break;
  }

  return blocks.join('\n\n');
}
