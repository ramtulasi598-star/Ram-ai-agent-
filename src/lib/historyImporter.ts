import JSZip from 'jszip';
import type { ChatMessage, Conversation, ConversationSource } from '../types.ts';

export type ImportSourceHint = 'auto' | 'chatgpt' | 'gemini' | 'claude' | 'custom';

export interface ImportParseResult {
  conversations: Conversation[];
  detectedSource: ConversationSource;
  warnings: string[];
}

const MAX_ZIP_ENTRIES = 20;
const MAX_TEXT_BYTES = 25 * 1024 * 1024; // 25 MB safety limit per extracted file
const MAX_CONVERSATIONS = 500;
const MAX_MESSAGES_PER_CONV = 200;
const MAX_MESSAGE_CHARS = 12000;

function sanitizeText(raw: string): string {
  return raw.replace(/\0/g, '').trim().slice(0, MAX_MESSAGE_CHARS);
}

function stableHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function makeImportedId(source: ConversationSource, extId: string): string {
  return `imp-${source}-${stableHash(extId)}`;
}

function toIsoDate(value: unknown, fallback?: string): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // OpenAI timestamps are usually seconds since epoch
    const ms = value > 1e12 ? value : value * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return fallback || new Date().toISOString();
}

function extractOpenAIPartsText(content: Record<string, unknown> | undefined): string {
  if (!content) return '';
  if (typeof content.text === 'string') return content.text;
  if (Array.isArray(content.parts)) {
    const pieces: string[] = [];
    for (const part of content.parts) {
      if (typeof part === 'string') {
        pieces.push(part);
      } else if (part && typeof part === 'object') {
        const obj = part as Record<string, unknown>;
        if (typeof obj.text === 'string') pieces.push(obj.text);
      }
    }
    return pieces.join('\n').trim();
  }
  return '';
}

function parseChatGPTArray(data: unknown[]): Conversation[] {
  const results: Conversation[] = [];

  for (const item of data) {
    if (results.length >= MAX_CONVERSATIONS) break;
    if (!item || typeof item !== 'object') continue;
    const convObj = item as Record<string, unknown>;
    const mapping = convObj.mapping;
    if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) continue;

    const mapRecord = mapping as Record<string, Record<string, unknown>>;
    const orderedNodes: Array<Record<string, unknown>> = [];

    // Follow active branch backwards from current_node when present
    const currentNodeId = typeof convObj.current_node === 'string' ? convObj.current_node : null;
    if (currentNodeId && Object.prototype.hasOwnProperty.call(mapRecord, currentNodeId)) {
      const visited = new Set<string>();
      let cursor: string | null = currentNodeId;
      while (cursor && !visited.has(cursor) && visited.size < 1500) {
        visited.add(cursor);
        const node: Record<string, unknown> | undefined = mapRecord[cursor];
        if (!node) break;
        orderedNodes.push(node);
        cursor = typeof node.parent === 'string' ? node.parent : null;
      }
      orderedNodes.reverse();
    } else {
      // Fallback: sort all nodes by create_time
      for (const key of Object.keys(mapRecord)) {
        orderedNodes.push(mapRecord[key]);
      }
      orderedNodes.sort((a, b) => {
        const ma = (a.message as Record<string, unknown> | undefined)?.create_time;
        const mb = (b.message as Record<string, unknown> | undefined)?.create_time;
        return (typeof ma === 'number' ? ma : 0) - (typeof mb === 'number' ? mb : 0);
      });
    }

    const messages: ChatMessage[] = [];
    for (const node of orderedNodes) {
      if (messages.length >= MAX_MESSAGES_PER_CONV) break;
      const msg = node.message as Record<string, unknown> | null | undefined;
      if (!msg || typeof msg !== 'object') continue;
      const author = msg.author as Record<string, unknown> | undefined;
      const roleRaw = typeof author?.role === 'string' ? author.role : '';
      if (roleRaw !== 'user' && roleRaw !== 'assistant') continue;

      const metadata = msg.metadata as Record<string, unknown> | undefined;
      if (metadata?.is_visually_hidden_from_conversation === true) continue;

      const rawText = extractOpenAIPartsText(msg.content as Record<string, unknown> | undefined);
      const cleaned = sanitizeText(rawText);
      if (!cleaned) continue;

      messages.push({
        id: typeof msg.id === 'string' ? msg.id : `cgpt-msg-${messages.length}-${stableHash(cleaned)}`,
        role: roleRaw === 'user' ? 'user' : 'assistant',
        content: cleaned,
        createdAt: toIsoDate(msg.create_time ?? convObj.create_time),
      });
    }

    if (messages.length === 0) continue;
    const titleRaw = typeof convObj.title === 'string' ? convObj.title.trim() : '';
    const title = (titleRaw || messages[0].content.slice(0, 60) || 'ChatGPT Conversation').slice(0, 80);
    const updatedAt = toIsoDate(
      convObj.update_time ?? convObj.create_time,
      messages[messages.length - 1].createdAt
    );
    const extId =
      typeof convObj.id === 'string' && convObj.id.trim()
        ? convObj.id.trim()
        : `${title}-${messages[0].createdAt}-${messages.length}`;

    results.push({
      id: makeImportedId('chatgpt', extId),
      externalId: extId,
      source: 'chatgpt',
      kind: 'chat',
      mode: 'assistant',
      title,
      messages,
      updatedAt,
    });
  }

  return results;
}

function extractClaudeText(msg: Record<string, unknown>): string {
  if (typeof msg.text === 'string' && msg.text.trim()) return msg.text;
  if (Array.isArray(msg.content)) {
    const pieces: string[] = [];
    for (const block of msg.content) {
      if (typeof block === 'string') {
        pieces.push(block);
      } else if (block && typeof block === 'object') {
        const b = block as Record<string, unknown>;
        if (b.type === 'text' && typeof b.text === 'string') pieces.push(b.text);
      }
    }
    return pieces.join('\n').trim();
  }
  return '';
}

function parseClaudeArray(data: unknown[]): Conversation[] {
  const results: Conversation[] = [];

  for (const item of data) {
    if (results.length >= MAX_CONVERSATIONS) break;
    if (!item || typeof item !== 'object') continue;
    const convObj = item as Record<string, unknown>;
    const rawMsgs = Array.isArray(convObj.chat_messages) ? convObj.chat_messages : null;
    if (!rawMsgs) continue;

    const messages: ChatMessage[] = [];
    for (const m of rawMsgs) {
      if (messages.length >= MAX_MESSAGES_PER_CONV) break;
      if (!m || typeof m !== 'object') continue;
      const msgObj = m as Record<string, unknown>;
      const sender = typeof msgObj.sender === 'string' ? msgObj.sender.toLowerCase() : '';
      const role: 'user' | 'assistant' | null =
        sender === 'human' || sender === 'user'
          ? 'user'
          : sender === 'assistant' || sender === 'claude'
          ? 'assistant'
          : null;
      if (!role) continue;

      const cleaned = sanitizeText(extractClaudeText(msgObj));
      if (!cleaned) continue;

      messages.push({
        id:
          typeof msgObj.uuid === 'string'
            ? msgObj.uuid
            : `cl-msg-${messages.length}-${stableHash(cleaned)}`,
        role,
        content: cleaned,
        createdAt: toIsoDate(msgObj.created_at ?? convObj.created_at),
      });
    }

    if (messages.length === 0) continue;
    const titleRaw =
      typeof convObj.name === 'string' && convObj.name.trim()
        ? convObj.name.trim()
        : typeof convObj.title === 'string'
        ? convObj.title.trim()
        : '';
    const title = (titleRaw || messages[0].content.slice(0, 60) || 'Claude Conversation').slice(0, 80);
    const updatedAt = toIsoDate(
      convObj.updated_at ?? convObj.created_at,
      messages[messages.length - 1].createdAt
    );
    const extId =
      typeof convObj.uuid === 'string' && convObj.uuid.trim()
        ? convObj.uuid.trim()
        : `${title}-${messages[0].createdAt}-${messages.length}`;

    results.push({
      id: makeImportedId('claude', extId),
      externalId: extId,
      source: 'claude',
      kind: 'chat',
      mode: 'assistant',
      title,
      messages,
      updatedAt,
    });
  }

  return results;
}

function parseGeminiTakeoutJson(data: unknown[]): Conversation[] {
  const results: Conversation[] = [];

  for (const item of data) {
    if (results.length >= MAX_CONVERSATIONS) break;
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;

    const header = typeof entry.header === 'string' ? entry.header : '';
    const titleRaw = typeof entry.title === 'string' ? entry.title : '';
    const isGemini =
      /gemini|bard/i.test(header) ||
      /prompted|gemini/i.test(titleRaw) ||
      Array.isArray(entry.safeHtmlItem);
    if (!isGemini && data.length > 50) continue;

    // Prompt lives in title ("Prompted ...")
    const promptText = sanitizeText(titleRaw.replace(/^Prompted\s+/i, '').trim());

    // Response lives in safeHtmlItem[].html (parsed safely to plain text without innerHTML execution)
    let replyText = '';
    if (Array.isArray(entry.safeHtmlItem)) {
      const parser = new DOMParser();
      const parts: string[] = [];
      for (const h of entry.safeHtmlItem) {
        if (h && typeof h === 'object') {
          const html = (h as Record<string, unknown>).html;
          if (typeof html === 'string' && html.trim()) {
            const doc = parser.parseFromString(html, 'text/html');
            const txt = (doc.body.textContent || '').trim();
            if (txt) parts.push(txt);
          }
        }
      }
      replyText = sanitizeText(parts.join('\n\n'));
    }

    if (!promptText && !replyText) continue;

    const createdAt = toIsoDate(entry.time);
    const messages: ChatMessage[] = [];
    if (promptText) {
      messages.push({
        id: `gem-u-${stableHash(`${createdAt}-${promptText}`)}`,
        role: 'user',
        content: promptText,
        createdAt,
      });
    }
    if (replyText) {
      messages.push({
        id: `gem-a-${stableHash(`${createdAt}-${replyText}`)}`,
        role: 'assistant',
        content: replyText,
        createdAt,
      });
    }

    const title = (promptText || replyText).slice(0, 72) || 'Gemini Conversation';
    const extId = `${createdAt}-${stableHash(`${promptText}|${replyText}`)}`;

    results.push({
      id: makeImportedId('gemini', extId),
      externalId: extId,
      source: 'gemini',
      kind: 'chat',
      mode: 'assistant',
      title,
      messages,
      updatedAt: createdAt,
    });
  }

  return results;
}

function parseGenericConversationsJson(
  parsed: unknown,
  fallbackSource: ConversationSource
): Conversation[] {
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).conversations)
    ? ((parsed as Record<string, unknown>).conversations as unknown[])
    : null;

  if (!arr) return [];
  const results: Conversation[] = [];

  for (const item of arr) {
    if (results.length >= MAX_CONVERSATIONS) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawMsgs = Array.isArray(obj.messages) ? obj.messages : null;
    if (!rawMsgs) continue;

    const messages: ChatMessage[] = [];
    for (const m of rawMsgs) {
      if (messages.length >= MAX_MESSAGES_PER_CONV) break;
      if (!m || typeof m !== 'object') continue;
      const msg = m as Record<string, unknown>;
      const roleStr = typeof msg.role === 'string' ? msg.role.toLowerCase() : '';
      const role: 'user' | 'assistant' | null =
        roleStr === 'user' || roleStr === 'human'
          ? 'user'
          : roleStr === 'assistant' || roleStr === 'model' || roleStr === 'bot' || roleStr === 'ai'
          ? 'assistant'
          : null;
      if (!role) continue;

      const textVal =
        typeof msg.content === 'string'
          ? msg.content
          : typeof msg.text === 'string'
          ? msg.text
          : '';
      const cleaned = sanitizeText(textVal);
      if (!cleaned) continue;

      messages.push({
        id:
          typeof msg.id === 'string'
            ? msg.id
            : `gen-msg-${messages.length}-${stableHash(cleaned)}`,
        role,
        content: cleaned,
        createdAt: toIsoDate(msg.createdAt ?? msg.timestamp ?? obj.updatedAt),
      });
    }

    if (messages.length === 0) continue;
    const title = (
      (typeof obj.title === 'string' && obj.title.trim()) ||
      messages[0].content.slice(0, 60) ||
      'Imported Conversation'
    ).slice(0, 80);
    const updatedAt = toIsoDate(obj.updatedAt ?? obj.createdAt, messages[messages.length - 1].createdAt);
    const source: ConversationSource =
      obj.source === 'chatgpt' ||
      obj.source === 'gemini' ||
      obj.source === 'claude' ||
      obj.source === 'ram' ||
      obj.source === 'custom'
        ? obj.source
        : fallbackSource;
    const extId =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `${title}-${messages[0].createdAt}-${messages.length}`;

    results.push({
      id: source === 'ram' ? extId : makeImportedId(source, extId),
      externalId: extId,
      source,
      kind: obj.kind === 'voice' ? 'voice' : 'chat',
      mode: 'assistant',
      title,
      messages,
      updatedAt,
    });
  }

  return results;
}

function parseGeminiTakeoutHtml(html: string): Conversation[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const cards = Array.from(doc.querySelectorAll('.outer-cell, .content-cell'));
  const results: Conversation[] = [];
  const seen = new Set<string>();

  for (const card of cards) {
    if (results.length >= MAX_CONVERSATIONS) break;
    const raw = (card.textContent || '').replace(/\s+/g, ' ').trim();
    if (!raw || raw.length < 15) continue;
    if (!/prompted/i.test(raw)) continue;

    // Split on first "Prompted "
    const idx = raw.search(/prompted\s+/i);
    if (idx < 0) continue;
    const after = raw.slice(idx).replace(/^prompted\s+/i, '').trim();
    const cleaned = sanitizeText(after);
    if (!cleaned || seen.has(cleaned.slice(0, 120))) continue;
    seen.add(cleaned.slice(0, 120));

    const nowIso = new Date().toISOString();
    const extId = stableHash(cleaned);
    results.push({
      id: makeImportedId('gemini', extId),
      externalId: extId,
      source: 'gemini',
      kind: 'chat',
      mode: 'assistant',
      title: cleaned.slice(0, 72) || 'Gemini Activity',
      messages: [
        {
          id: `gem-html-${extId}`,
          role: 'user',
          content: cleaned,
          createdAt: nowIso,
        },
      ],
      updatedAt: nowIso,
    });
  }

  return results;
}

export function parsePlainTranscript(
  text: string,
  sourceHint: ImportSourceHint = 'custom',
  customTitle = ''
): ImportParseResult {
  const resolvedSource: ConversationSource =
    sourceHint === 'auto' ? 'custom' : sourceHint;
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { conversations: [], detectedSource: resolvedSource, warnings: ['No text found to import.'] };
  }

  const lines = normalized.split('\n');
  const messages: ChatMessage[] = [];
  let currentRole: 'user' | 'assistant' | null = null;
  let buffer: string[] = [];

  const speakerPattern =
    /^(user|you|me|human|assistant|ram|chatgpt|gpt|gemini|bard|claude|ai|bot)\s*[:\-–]\s*(.*)$/i;

  const flush = () => {
    const content = sanitizeText(buffer.join('\n').trim());
    if (content && currentRole && messages.length < MAX_MESSAGES_PER_CONV) {
      messages.push({
        id: `txt-${messages.length}-${stableHash(content)}`,
        role: currentRole,
        content,
        createdAt: new Date().toISOString(),
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    const match = line.match(speakerPattern);
    if (match) {
      flush();
      const speaker = match[1].toLowerCase();
      currentRole =
        speaker === 'user' || speaker === 'you' || speaker === 'me' || speaker === 'human'
          ? 'user'
          : 'assistant';
      if (match[2]) buffer.push(match[2]);
    } else if (currentRole) {
      buffer.push(line);
    } else {
      currentRole = 'user';
      buffer.push(line);
    }
  }
  flush();

  if (messages.length === 0) {
    return {
      conversations: [],
      detectedSource: resolvedSource,
      warnings: ['Could not extract messages from that text.'],
    };
  }

  const title = (customTitle.trim() || messages[0].content.slice(0, 64) || 'Imported Conversation').slice(
    0,
    80
  );
  const extId = stableHash(`${resolvedSource}:${title}:${normalized.slice(0, 500)}:${messages.length}`);

  return {
    conversations: [
      {
        id: makeImportedId(resolvedSource, extId),
        externalId: extId,
        source: resolvedSource,
        kind: 'chat',
        mode: 'assistant',
        title,
        messages,
        updatedAt: new Date().toISOString(),
      },
    ],
    detectedSource: resolvedSource,
    warnings: [],
  };
}

function parseJsonString(rawJson: string, sourceHint: ImportSourceHint): ImportParseResult {
  const warnings: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      conversations: [],
      detectedSource: sourceHint === 'auto' ? 'custom' : sourceHint,
      warnings: ['Invalid JSON format.'],
    };
  }

  if (Array.isArray(parsed)) {
    const sample = parsed[0] as Record<string, unknown> | undefined;

    if (sourceHint === 'chatgpt' || (sourceHint === 'auto' && sample && 'mapping' in sample)) {
      const convs = parseChatGPTArray(parsed);
      if (convs.length > 0) return { conversations: convs, detectedSource: 'chatgpt', warnings };
    }

    if (
      sourceHint === 'claude' ||
      (sourceHint === 'auto' && sample && 'chat_messages' in sample)
    ) {
      const convs = parseClaudeArray(parsed);
      if (convs.length > 0) return { conversations: convs, detectedSource: 'claude', warnings };
    }

    if (
      sourceHint === 'gemini' ||
      (sourceHint === 'auto' &&
        sample &&
        ('safeHtmlItem' in sample || ('header' in sample && /gemini|bard/i.test(String(sample.header)))))
    ) {
      const convs = parseGeminiTakeoutJson(parsed);
      if (convs.length > 0) return { conversations: convs, detectedSource: 'gemini', warnings };
    }

    const fallbackSource: ConversationSource = sourceHint === 'auto' ? 'custom' : sourceHint;
    const generic = parseGenericConversationsJson(parsed, fallbackSource);
    if (generic.length > 0) return { conversations: generic, detectedSource: fallbackSource, warnings };
  }

  // Object wrapper (e.g., RAM backup or { conversations: [...] })
  const fallbackSource: ConversationSource = sourceHint === 'auto' ? 'custom' : sourceHint;
  const wrapped = parseGenericConversationsJson(parsed, fallbackSource);
  if (wrapped.length > 0) {
    return { conversations: wrapped, detectedSource: wrapped[0].source || fallbackSource, warnings };
  }

  return {
    conversations: [],
    detectedSource: fallbackSource,
    warnings: ['No supported conversation messages were found in this JSON file.'],
  };
}

export async function parseHistoryFile(
  file: File,
  sourceHint: ImportSourceHint = 'auto'
): Promise<ImportParseResult> {
  const lowerName = file.name.toLowerCase();
  const warnings: string[] = [];

  if (lowerName.endsWith('.zip')) {
    if (file.size > 60 * 1024 * 1024) {
      return {
        conversations: [],
        detectedSource: sourceHint === 'auto' ? 'custom' : sourceHint,
        warnings: ['ZIP archive exceeds the 60 MB limit. Extract and upload just conversations.json or MyActivity.json.'],
      };
    }
    const buffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);
    const entries = Object.values(zip.files)
      .filter((entry) => !entry.dir)
      .filter((entry) => {
        const n = entry.name.toLowerCase();
        // Prioritize known export files first
        return (
          n.endsWith('conversations.json') ||
          n.endsWith('myactivity.json') ||
          n.endsWith('myactivity.html') ||
          n.endsWith('.json') ||
          n.endsWith('.html') ||
          n.endsWith('.txt') ||
          n.endsWith('.md')
        );
      })
      .sort((a, b) => {
        const score = (name: string) => {
          const n = name.toLowerCase();
          if (n.endsWith('conversations.json')) return 0;
          if (n.endsWith('myactivity.json')) return 1;
          if (n.endsWith('myactivity.html')) return 2;
          return 3;
        };
        return score(a.name) - score(b.name);
      })
      .slice(0, MAX_ZIP_ENTRIES);

    const collected: Conversation[] = [];
    let detected: ConversationSource = sourceHint === 'auto' ? 'custom' : sourceHint;

    for (const entry of entries) {
      if (collected.length >= MAX_CONVERSATIONS) break;
      const n = entry.name.toLowerCase();
      // Skip metadata-only JSON files inside exports
      if (/(users|projects|memories|shared_conversations|message_feedback)\.json$/i.test(n)) {
        continue;
      }

      const content = await entry.async('string');
      if (content.length > MAX_TEXT_BYTES) {
        warnings.push(`Skipped ${entry.name} (exceeds 25 MB safety limit).`);
        continue;
      }

      let res: ImportParseResult;
      if (n.endsWith('.json')) {
        res = parseJsonString(content, sourceHint);
      } else if (n.endsWith('.html')) {
        const convs = parseGeminiTakeoutHtml(content);
        res = { conversations: convs, detectedSource: 'gemini', warnings: [] };
      } else {
        res = parsePlainTranscript(content, sourceHint, entry.name.replace(/\.[^.]+$/, ''));
      }

      if (res.conversations.length > 0) {
        detected = res.detectedSource;
        collected.push(...res.conversations);
        // If we already parsed the primary conversations.json, avoid reading unrelated tiny JSONs
        if (n.endsWith('conversations.json') || n.endsWith('myactivity.json')) {
          break;
        }
      }
    }

    if (collected.length === 0) {
      warnings.push(
        'Could not find conversations inside the ZIP archive. Look for conversations.json (ChatGPT/Claude) or MyActivity.json / MyActivity.html (Google Takeout).'
      );
    }

    return {
      conversations: collected.slice(0, MAX_CONVERSATIONS),
      detectedSource: detected,
      warnings,
    };
  }

  if (file.size > MAX_TEXT_BYTES) {
    return {
      conversations: [],
      detectedSource: sourceHint === 'auto' ? 'custom' : sourceHint,
      warnings: ['File exceeds the 25 MB limit. Try uploading only conversations.json or MyActivity.json.'],
    };
  }

  const text = await file.text();

  if (lowerName.endsWith('.json')) {
    return parseJsonString(text, sourceHint);
  }
  if (lowerName.endsWith('.html') || lowerName.endsWith('.htm')) {
    const convs = parseGeminiTakeoutHtml(text);
    return {
      conversations: convs,
      detectedSource: 'gemini',
      warnings: convs.length === 0 ? ['No Gemini prompts found in that HTML file.'] : [],
    };
  }
  return parsePlainTranscript(text, sourceHint, file.name.replace(/\.[^.]+$/, ''));
}

export function mergeImportedConversations(
  existing: Conversation[],
  incoming: Conversation[]
): { merged: Conversation[]; addedCount: number; updatedCount: number } {
  const byId = new Map<string, Conversation>();
  for (const c of existing) {
    byId.set(c.id, c);
  }

  let addedCount = 0;
  let updatedCount = 0;

  for (const conv of incoming) {
    const prev = byId.get(conv.id);
    if (!prev) {
      byId.set(conv.id, conv);
      addedCount++;
    } else if (conv.messages.length > prev.messages.length) {
      byId.set(conv.id, { ...prev, ...conv });
      updatedCount++;
    }
  }

  const merged = Array.from(byId.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  return { merged, addedCount, updatedCount };
}
