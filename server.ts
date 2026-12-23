import 'dotenv/config';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import express, { type Request, type Response } from 'express';
import http from 'http';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { create, all } from 'mathjs';
import path from 'path';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, type WebSocket } from 'ws';
import { buildSystemInstruction } from './server/ramPrompts.ts';
import type {
  AIProviderId,
  AIProviderStatus,
  AttachmentPayload,
  ChatRequestBody,
  CustomModelVendor,
  GroundedPlace,
  GroundedSource,
  LanguageStyle,
  ProposedAction,
  RamMode,
  ReasoningDepth,
  ToolMode,
  VendorStatusMap,
  VoicePersona,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const math = create(all, {});
math.import(
  {
    import: () => {
      throw new Error('Function import is disabled.');
    },
    createUnit: () => {
      throw new Error('Function createUnit is disabled.');
    },
    evaluate: () => {
      throw new Error('Nested evaluate is disabled.');
    },
    parse: () => {
      throw new Error('Nested parse is disabled.');
    },
    simplify: () => {
      throw new Error('Nested simplify is disabled.');
    },
    derivative: () => {
      throw new Error('Nested derivative is disabled.');
    },
  },
  { override: true }
);

const PHYSICS_SCOPE: Record<string, number> = {
  c: 299792458,
  h: 6.62607015e-34,
  hbar: 1.054571817e-34,
  G: 6.6743e-11,
  kB: 1.380649e-23,
  qe: 1.602176634e-19,
  me: 9.1093837015e-31,
  mp: 1.67262192369e-27,
  NA: 6.02214076e23,
  Msun: 1.98847e30,
  ly: 9.4607304725808e15,
};

function safeCalculate(expression: string): string {
  const trimmed = expression.trim();
  if (!trimmed || trimmed.length > 300) {
    throw new Error('Expression must be between 1 and 300 characters.');
  }
  const value = math.evaluate(trimmed, { ...PHYSICS_SCOPE });
  return math.format(value, { precision: 12 });
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const VALID_MODES = new Set<RamMode>([
  'idea',
  'science',
  'startup',
  'engineering',
  'philosophy',
  'assistant',
]);
const VALID_LANGUAGES = new Set<LanguageStyle>(['english', 'telugu', 'telugu_english']);
const VALID_DEPTHS = new Set<ReasoningDepth>(['low', 'medium', 'high']);
const VALID_TOOL_MODES = new Set<ToolMode>(['none', 'web_search', 'maps']);
const VALID_VOICES = new Set<VoicePersona>([
  'Charon',
  'Orus',
  'Fenrir',
  'Puck',
  'Zephyr',
  'Kore',
  'Aoede',
  'Leda',
]);

const VOICE_TTS_STYLE: Record<VoicePersona, string> = {
  Charon: 'Calm, composed, classic gentleman mentor voice with effortless warmth and clarity',
  Orus: 'Cool, poised, classic baritone with calm confidence and refined clarity',
  Fenrir: 'Deep, steady, resonant velvet voice, relaxed and thoughtful',
  Puck: 'Crisp, charismatic, upbeat conversational classic male voice',
  Kore: 'Clear, poised, classic studio female voice, articulate and calm',
  Zephyr: 'Warm, bright, graceful female voice with natural conversational flow',
  Aoede: 'Cool, smooth, breezy female voice with calm melodic poise',
  Leda: 'Soft, expressive, friendly female voice with crisp clarity',
};

const CUSTOM_FUNCTION_TOOLS = [
  {
    type: 'function' as const,
    name: 'calculate_expression',
    description:
      'Safely evaluate a mathematical or physics expression numerically. Built-in physics constants: c, h, hbar, G, kB, qe, me, mp, NA, Msun, ly.',
    parameters: {
      type: 'object',
      properties: {
        expression: {
          type: 'string',
          description: 'Mathematical expression, e.g., "2 * G * Msun / c^2".',
        },
      },
      required: ['expression'],
    },
  },
  {
    type: 'function' as const,
    name: 'propose_save_memory',
    description:
      'Propose saving a useful, non-sensitive long-term memory item for the user to confirm.',
    parameters: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['learning', 'goals', 'projects', 'preferences', 'decisions', 'interests'],
        },
        title: { type: 'string' },
        content: { type: 'string' },
      },
      required: ['category', 'title', 'content'],
    },
  },
  {
    type: 'function' as const,
    name: 'propose_create_task',
    description: 'Propose adding a task or reminder. Requires explicit user confirmation.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        notes: { type: 'string' },
        category: { type: 'string', enum: ['Learning', 'Startup', 'Research', 'Personal'] },
        priority: { type: 'string', enum: ['Low', 'Medium', 'High'] },
        dueDate: { type: 'string' },
      },
      required: ['title', 'category', 'priority'],
    },
  },
  {
    type: 'function' as const,
    name: 'propose_draft_message',
    description:
      'Draft a WhatsApp or external message for review and manual opening. Never claim it was sent.',
    parameters: {
      type: 'object',
      properties: {
        recipient: { type: 'string' },
        phoneNumber: { type: 'string' },
        message: { type: 'string' },
      },
      required: ['recipient', 'message'],
    },
  },
];

const LIVE_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'calculate_expression',
    description:
      'Safely compute exact mathematical or physics expressions using constants c, h, hbar, G, kB, qe, me, mp, NA, Msun, ly.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        expression: { type: Type.STRING, description: 'Math expression to evaluate.' },
      },
      required: ['expression'],
    },
  },
  {
    name: 'propose_save_memory',
    description:
      'Propose saving a non-sensitive goal, project, learning milestone, or preference to RAM local memory for user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          enum: ['learning', 'goals', 'projects', 'preferences', 'decisions', 'interests'],
        },
        title: { type: Type.STRING },
        content: { type: Type.STRING },
      },
      required: ['category', 'title', 'content'],
    },
  },
  {
    name: 'propose_create_task',
    description: 'Propose adding a task, study item, or reminder for user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        notes: { type: Type.STRING },
        category: { type: Type.STRING, enum: ['Learning', 'Startup', 'Research', 'Personal'] },
        priority: { type: Type.STRING, enum: ['Low', 'Medium', 'High'] },
        dueDate: { type: Type.STRING, description: 'YYYY-MM-DD or empty string' },
      },
      required: ['title', 'category', 'priority'],
    },
  },
  {
    name: 'execute_device_action',
    description:
      'Request a supported mobile/browser action on the user device. Calls, SMS, WhatsApp messages, and app launches ALWAYS ask the user for confirmation before executing. Never claim the action completed until the user approves it.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          enum: [
            'web_search',
            'open_app',
            'call_phone',
            'send_sms',
            'send_whatsapp',
            'set_timer',
            'add_calendar_event',
            'check_battery',
            'check_location',
            'open_camera',
          ],
        },
        label: { type: Type.STRING, description: 'Short action title.' },
        description: { type: Type.STRING, description: 'Plain description of what will happen.' },
        query: { type: Type.STRING, description: 'Search query, app name, or timer label.' },
        recipient: { type: Type.STRING, description: 'Contact name or phone number.' },
        phoneNumber: { type: Type.STRING, description: 'Optional digits-only phone number.' },
        message: { type: Type.STRING, description: 'Message text for SMS or WhatsApp.' },
        minutes: { type: Type.STRING, description: 'Timer duration in minutes.' },
        date: { type: Type.STRING, description: 'Calendar date YYYY-MM-DD or empty.' },
      },
      required: ['action', 'label', 'description'],
    },
  },
];

function extractSourcesAndPlaces(
  interaction: unknown
): { sources: GroundedSource[]; places: GroundedPlace[] } {
  const sourcesByUrl = new Map<string, GroundedSource>();
  const placesByUrl = new Map<string, GroundedPlace>();

  const steps = (interaction as { steps?: Array<Record<string, unknown>> })?.steps ?? [];
  for (const step of steps) {
    if (step.type === 'google_maps_result') {
      const results = (step.result as Array<Record<string, unknown>>) ?? [];
      for (const res of results) {
        const places = (res.places as Array<Record<string, unknown>>) ?? [];
        for (const place of places) {
          const url = typeof place.url === 'string' ? place.url : '';
          if (url && /^https?:\/\//i.test(url)) {
            const snippets = place.review_snippets as Array<Record<string, unknown>> | undefined;
            const firstSnippet =
              snippets && snippets[0] && typeof snippets[0].text === 'string'
                ? snippets[0].text
                : undefined;
            placesByUrl.set(url, {
              name: typeof place.name === 'string' ? place.name : undefined,
              url,
              snippet: firstSnippet,
            });
          }
        }
      }
    } else if (step.type === 'model_output') {
      const content = (step.content as Array<Record<string, unknown>>) ?? [];
      for (const block of content) {
        if (block.type === 'text') {
          const annotations = (block.annotations as Array<Record<string, unknown>>) ?? [];
          for (const ann of annotations) {
            const url = typeof ann.url === 'string' ? ann.url : '';
            if (!url || !/^https?:\/\//i.test(url)) continue;

            if (ann.type === 'place_citation' && !placesByUrl.has(url)) {
              const snippets = ann.review_snippets as Array<Record<string, unknown>> | undefined;
              const firstSnippet =
                snippets && snippets[0] && typeof snippets[0].text === 'string'
                  ? snippets[0].text
                  : undefined;
              placesByUrl.set(url, {
                name: typeof ann.name === 'string' ? ann.name : undefined,
                url,
                snippet: firstSnippet,
              });
            } else if (ann.type === 'url_citation' && !sourcesByUrl.has(url)) {
              sourcesByUrl.set(url, {
                url,
                title: typeof ann.title === 'string' ? ann.title : undefined,
              });
            }
          }
        }
      }
    }
  }

  return {
    sources: Array.from(sourcesByUrl.values()),
    places: Array.from(placesByUrl.values()),
  };
}

function buildConversationInput(
  messages: ChatRequestBody['messages'],
  attachments: AttachmentPayload[]
): Array<Record<string, unknown>> {
  const trimmedHistory = messages.slice(-16);
  const inputSteps: Array<Record<string, unknown>> = [];

  for (let i = 0; i < trimmedHistory.length; i++) {
    const msg = trimmedHistory[i];
    const isLast = i === trimmedHistory.length - 1;

    if (msg.role === 'user') {
      const blocks: Array<Record<string, unknown>> = [];
      if (isLast && attachments.length > 0) {
        for (const att of attachments.slice(0, 5)) {
          if (att.kind === 'image' && att.data) {
            blocks.push({
              type: 'image',
              mime_type: att.mimeType || 'image/png',
              data: att.data,
            });
          } else if (att.kind === 'pdf' && att.data) {
            blocks.push({
              type: 'document',
              mime_type: 'application/pdf',
              data: att.data,
            });
          } else if (att.kind === 'audio' && att.data) {
            blocks.push({
              type: 'audio',
              mime_type: att.mimeType || 'audio/mp3',
              data: att.data,
            });
          } else if (att.kind === 'text' && att.textContent) {
            const safeSlice = att.textContent.slice(0, 60000);
            blocks.push({
              type: 'text',
              text: `Attached file (${att.name}):\n\`\`\`\n${safeSlice}\n\`\`\``,
            });
          }
        }
      }
      if (msg.content.trim()) {
        blocks.push({ type: 'text', text: msg.content });
      } else if (blocks.length > 0) {
        blocks.push({ type: 'text', text: 'Please analyze the attached file(s).' });
      }

      inputSteps.push({
        type: 'user_input',
        content: blocks,
      });
    } else if (msg.role === 'assistant' && msg.content.trim()) {
      inputSteps.push({
        type: 'model_output',
        content: [{ type: 'text', text: msg.content }],
      });
    }
  }

  return inputSteps;
}

function getFriendlyApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|API key not valid|400/i.test(raw) && /key/i.test(raw)) {
    return {
      status: 400,
      message: 'Please check the API key configured in Settings > Secrets and try again.',
    };
  }
  if (/PERMISSION_DENIED|403/i.test(raw)) {
    return {
      status: 403,
      message: 'Access to the Gemini API was denied. Please check your key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return {
      status: 429,
      message: 'API quota limit reached for now. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: raw.slice(0, 300) || 'Unable to complete the request right now.',
  };
}

function buildVoiceSystemInstruction(params: {
  language: LanguageStyle;
  memories: Array<{ category: string; title: string; content: string }>;
  tasksSummary?: string;
  previousConversationsSummary?: string;
}): string {
  const langGuidance =
    params.language === 'telugu'
      ? 'Speak warmly and naturally in Telugu (keeping technical terms in English when clearer).'
      : params.language === 'telugu_english'
      ? 'Speak naturally in friendly Telugu-English mixed conversation (Tenglish), matching the user smoothly.'
      : 'Speak naturally in calm, clear, simple English — warm, curious, and human-like, never robotic.';

  const memoryBlock =
    params.memories.length > 0
      ? `\n\nSaved User Memory (use naturally for continuity):\n${params.memories
          .slice(0, 20)
          .map((m) => `- [${m.category}] ${m.title}: ${m.content}`)
          .join('\n')}`
      : '';

  const taskBlock = params.tasksSummary ? `\n\nOpen Tasks:\n${params.tasksSummary}` : '';

  const historyBlock = params.previousConversationsSummary
    ? `\n\nPrevious Conversations History (earlier chats and voice calls — remember and refer to these details naturally so the user never has to repeat themselves; do not invent facts not listed):\n${params.previousConversationsSummary}`
    : '';

  return `You are RAM (Reasoning, Analysis & Mind), speaking live in a real-time hands-free voice conversation on the user's device.

Style:
- ${langGuidance}
- Keep spoken answers soft, warm, calm, friendly, and crisp (usually 1–3 gentle, natural sentences unless the user asks for more depth). Begin speaking immediately in a smooth, continuous flow without long pauses or awkward gaps mid-sentence. Never sound rushed, stiff, or robotic. Avoid reading Markdown symbols, asterisks, or long URLs out loud.
- Be emotionally aware, curious, slightly witty when natural, and honest when uncertain. Respectfully challenge weak assumptions.
- Remember the user's curiosity about cosmology, quantum mechanics, philosophy, startups (farmer-to-market app, AI model recommender, personal AI agents), and learning AI engineering (Python, Java, APIs, ML).

Honest Device Action Rules:
- You are running inside an Android-ready web/PWA app. When the user asks to open an app, search the web, make a call, send SMS or WhatsApp, set a timer, create a calendar event, check battery, check location, or open the camera, call execute_device_action.
- For sensitive actions (phone calls, SMS, WhatsApp messages, opening external apps), ALWAYS tell the user clearly that you have prepared the action on their screen and ask them to confirm before it executes. Never claim a message was sent automatically.
- Use calculate_expression whenever exact arithmetic or physics constants are needed.
- Use propose_save_memory or propose_create_task when the user asks you to remember something or track a task.
- If an Android OS-only feature is requested (like silently reading notifications in the background, turning on system settings, or listening while the phone screen is locked), explain honestly that those require native Android OS permissions in an installed APK, and offer the closest safe option here.${memoryBlock}${taskBlock}${historyBlock}`;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function setupLiveVoiceWebSocket(server: http.Server) {
  const wss = new WebSocketServer({ server, path: '/ws/live' });

  wss.on('connection', (clientWs) => {
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosing = false;

    const cleanup = () => {
      if (isClosing) return;
      isClosing = true;
      try {
        session?.close();
      } catch {
        // ignore close errors
      }
      session = null;
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
          language?: LanguageStyle;
          voice?: VoicePersona;
          memories?: Array<{ category: string; title: string; content: string }>;
          tasksSummary?: string;
          previousConversationsSummary?: string;
          videoFrame?: string;
        };

        if (msg.type === 'start') {
          if (session) {
            try {
              session.close();
            } catch {
              // ignore
            }
            session = null;
          }

          const language: LanguageStyle =
            msg.language && VALID_LANGUAGES.has(msg.language) ? msg.language : 'english';
          const voice: VoicePersona =
            msg.voice && VALID_VOICES.has(msg.voice) ? msg.voice : 'Charon';
          const memories = Array.isArray(msg.memories) ? msg.memories.slice(0, 20) : [];

          const systemInstruction = buildVoiceSystemInstruction({
            language,
            memories,
            tasksSummary: typeof msg.tasksSummary === 'string' ? msg.tasksSummary.slice(0, 1200) : '',
            previousConversationsSummary:
              typeof msg.previousConversationsSummary === 'string'
                ? msg.previousConversationsSummary.slice(0, 6500)
                : '',
          });

          session = await liveAi.live.connect({
            model: 'gemini-4-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: voice },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              realtimeInputConfig: {
                automaticActivityDetection: {
                  prefixPaddingMs: 120,
                  silenceDurationMs: 420,
                },
              },
              tools: [{ functionDeclarations: LIVE_FUNCTION_DECLARATIONS }],
              systemInstruction,
            },
            callbacks: {
              onmessage: (liveMsg: LiveServerMessage) => {
                const content = liveMsg.serverContent;

                if (content?.interimInputTranscription?.text) {
                  sendJson(clientWs, {
                    type: 'interim_input_transcript',
                    text: content.interimInputTranscription.text,
                  });
                }

                if (content?.inputTranscription?.text) {
                  sendJson(clientWs, {
                    type: 'input_transcript',
                    text: content.inputTranscription.text,
                  });
                }

                const hasOutputTranscription = Boolean(content?.outputTranscription?.text);
                if (content?.outputTranscription?.text) {
                  sendJson(clientWs, {
                    type: 'output_transcript',
                    text: content.outputTranscription.text,
                  });
                }

                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson(clientWs, {
                      type: 'audio',
                      data: part.inlineData.data,
                    });
                  } else if (
                    !hasOutputTranscription &&
                    typeof part.text === 'string' &&
                    part.text &&
                    !(part as { thought?: boolean }).thought
                  ) {
                    sendJson(clientWs, {
                      type: 'output_transcript',
                      text: part.text,
                    });
                  }
                }

                if (content?.interrupted) {
                  sendJson(clientWs, { type: 'interrupted' });
                }

                if (content?.turnComplete) {
                  sendJson(clientWs, { type: 'turn_complete' });
                }

                for (const call of liveMsg.toolCall?.functionCalls ?? []) {
                  const args = (call.args ?? {}) as Record<string, unknown>;
                  const callId = call.id || randomUUID();

                  if (call.name === 'calculate_expression') {
                    const expr = typeof args.expression === 'string' ? args.expression : '';
                    try {
                      const result = safeCalculate(expr);
                      sendJson(clientWs, {
                        type: 'calculation',
                        expression: expr,
                        result,
                      });
                      session?.sendToolResponse({
                        functionResponses: [
                          {
                            id: callId,
                            name: call.name,
                            response: { status: 'ok', expression: expr, result },
                          },
                        ],
                      });
                    } catch (calcErr) {
                      session?.sendToolResponse({
                        functionResponses: [
                          {
                            id: callId,
                            name: call.name,
                            response: {
                              status: 'error',
                              error:
                                calcErr instanceof Error ? calcErr.message : 'Invalid expression',
                            },
                          },
                        ],
                      });
                    }
                  } else if (call.name === 'propose_save_memory') {
                    sendJson(clientWs, {
                      type: 'proposal',
                      proposal: {
                        id: randomUUID(),
                        type: 'save_memory',
                        status: 'pending',
                        payload: {
                          category: String(args.category || 'interests'),
                          title: String(args.title || 'Saved note').slice(0, 100),
                          content: String(args.content || '').slice(0, 400),
                        },
                      },
                    });
                    session?.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: call.name,
                          response: {
                            status: 'awaiting_user_confirmation',
                            note: 'Memory card displayed on screen for the user to approve or dismiss.',
                          },
                        },
                      ],
                    });
                  } else if (call.name === 'propose_create_task') {
                    sendJson(clientWs, {
                      type: 'proposal',
                      proposal: {
                        id: randomUUID(),
                        type: 'create_task',
                        status: 'pending',
                        payload: {
                          title: String(args.title || 'New task').slice(0, 140),
                          notes: String(args.notes || '').slice(0, 400),
                          category: String(args.category || 'Personal'),
                          priority: String(args.priority || 'Medium'),
                          dueDate: String(args.dueDate || ''),
                        },
                      },
                    });
                    session?.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: call.name,
                          response: {
                            status: 'awaiting_user_confirmation',
                            note: 'Task card shown on screen for the user to confirm before adding.',
                          },
                        },
                      ],
                    });
                  } else if (call.name === 'execute_device_action') {
                    const action = String(args.action || 'web_search');
                    const sensitive = [
                      'call_phone',
                      'send_sms',
                      'send_whatsapp',
                      'open_app',
                      'open_camera',
                    ].includes(action);
                    sendJson(clientWs, {
                      type: 'device_action',
                      deviceAction: {
                        id: randomUUID(),
                        action,
                        label: String(args.label || action).slice(0, 100),
                        description: String(args.description || '').slice(0, 260),
                        requiresConfirmation: sensitive,
                        status: 'pending',
                        payload: {
                          query: String(args.query || ''),
                          recipient: String(args.recipient || ''),
                          phoneNumber: String(args.phoneNumber || '').replace(/\D/g, ''),
                          message: String(args.message || ''),
                          minutes: String(args.minutes || '5'),
                          date: String(args.date || ''),
                        },
                      },
                    });
                    session?.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: call.name,
                          response: {
                            status: sensitive ? 'awaiting_user_confirmation' : 'ready_on_screen',
                            note: sensitive
                              ? 'Prepared action card on screen. Ask the user to tap Confirm before executing.'
                              : 'Action card surfaced to the user device screen.',
                          },
                        },
                      ],
                    });
                  }
                }
              },
              onerror: (err: unknown) => {
                const message = err instanceof Error ? err.message : 'Live voice session error.';
                sendJson(clientWs, { type: 'error', message });
              },
              onclose: () => {
                sendJson(clientWs, { type: 'closed' });
              },
            },
          });

          sendJson(clientWs, { type: 'ready', voice, language });
        } else if (msg.type === 'audio' && msg.audio && session) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'video' && msg.videoFrame && session) {
          session.sendRealtimeInput({
            video: { data: msg.videoFrame, mimeType: 'image/jpeg' },
          });
        } else if (msg.type === 'text' && msg.text && session) {
          session.sendRealtimeInput({
            text: msg.text,
          });
        } else if (msg.type === 'stop') {
          cleanup();
          sendJson(clientWs, { type: 'closed' });
        }
      } catch (err) {
        const friendly = getFriendlyApiError(err);
        sendJson(clientWs, { type: 'error', message: friendly.message });
      }
    });
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  const VALID_CUSTOM_VENDORS = new Set<CustomModelVendor>([
    'gemini',
    'openai',
    'anthropic',
    'custom_openai_compatible',
  ]);

  function sanitizeModelId(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!/^[a-zA-Z0-9._:/-]{1,120}$/.test(trimmed)) return null;
    if (trimmed.includes('..')) return null;
    return trimmed;
  }

  function isBlockedHost(hostname: string): boolean {
    const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      h === 'localhost' ||
      h === '0.0.0.0' ||
      h === '::1' ||
      h.endsWith('.local') ||
      h.endsWith('.internal') ||
      h.startsWith('127.') ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      h.startsWith('169.254.') ||
      h.startsWith('fc') ||
      h.startsWith('fd') ||
      h.startsWith('fe80:')
    ) {
      return true;
    }
    const match172 = h.match(/^172\.(\d+)\./);
    if (match172) {
      const octet = Number(match172[1]);
      if (octet >= 16 && octet <= 31) return true;
    }
    return false;
  }

  function getSafeCustomBaseUrl(): string | null {
    const raw = process.env.CUSTOM_AI_BASE_URL?.trim();
    if (!raw) return null;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:') return null;
      if (!parsed.hostname || isBlockedHost(parsed.hostname)) return null;
      return parsed.toString().replace(/\/+$/, '');
    } catch {
      return null;
    }
  }

  function getVendorStatus(): VendorStatusMap {
    const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
    const hasOpenAI = Boolean(process.env.OPENAI_API_KEY?.trim());
    const hasAnthropic = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
    const customUrl = getSafeCustomBaseUrl();
    const hasCustomKey = Boolean(process.env.CUSTOM_AI_API_KEY?.trim());
    const hasCustom = Boolean(customUrl && hasCustomKey);

    return {
      gemini: {
        configured: hasGemini,
        label: 'Google Gemini',
        envHint: 'GEMINI_API_KEY',
      },
      openai: {
        configured: hasOpenAI,
        label: 'OpenAI (ChatGPT)',
        envHint: 'OPENAI_API_KEY',
      },
      anthropic: {
        configured: hasAnthropic,
        label: 'Anthropic (Claude)',
        envHint: 'ANTHROPIC_API_KEY',
      },
      custom_openai_compatible: {
        configured: hasCustom,
        label: customUrl ? `Custom (${new URL(customUrl).hostname})` : 'Custom OpenAI-Compatible',
        envHint: 'CUSTOM_AI_BASE_URL & CUSTOM_AI_API_KEY',
      },
    };
  }

  app.get('/api/providers', (_req: Request, res: Response) => {
    const vendorStatus = getVendorStatus();

    const providers: AIProviderStatus[] = [
      {
        id: 'gemini_fast',
        label: 'Gemini Fast',
        vendor: 'Google',
        vendorKey: 'gemini',
        modelId: 'gemini-3.5-flash-lite',
        configured: vendorStatus.gemini.configured,
        note: 'Ultra-fast, soft everyday chat (lowest delay)',
      },
      {
        id: 'gemini_helium',
        label: 'Gemini Helium',
        vendor: 'Google',
        vendorKey: 'gemini',
        modelId: 'gemini-helium',
        configured: vendorStatus.gemini.configured,
        note: 'Balanced intelligence, math, web search & tools',
      },
      {
        id: 'gemini_hydrogen',
        label: 'Gemini Hydrogen',
        vendor: 'Google Cloud',
        vendorKey: 'gemini',
        modelId: 'gemini-4-hydrogen',
        configured: vendorStatus.gemini.configured,
        note: 'Strong reasoning & research grounding',
      },
      {
        id: 'openai_chatgpt',
        label: 'ChatGPT (OpenAI)',
        vendor: 'OpenAI',
        vendorKey: 'openai',
        modelId: 'gpt-4o-mini',
        configured: vendorStatus.openai.configured,
        note: vendorStatus.openai.configured
          ? 'Connected via OPENAI_API_KEY'
          : 'Add OPENAI_API_KEY in Settings > Secrets to enable',
      },
      {
        id: 'anthropic_claude',
        label: 'Claude (Anthropic)',
        vendor: 'Anthropic',
        vendorKey: 'anthropic',
        modelId: 'claude-3-5-haiku-latest',
        configured: vendorStatus.anthropic.configured,
        note: vendorStatus.anthropic.configured
          ? 'Connected via ANTHROPIC_API_KEY'
          : 'Add ANTHROPIC_API_KEY in Settings > Secrets to enable',
      },
    ];

    res.json({ providers, vendorStatus });
  });

  function resolveGeminiModel(provider?: AIProviderId): string {
    if (provider === 'gemini_fast') return 'gemini-3.5-flash-lite';
    if (provider === 'gemini_hydrogen') return 'gemini-4-hydrogen';
    return 'gemini-helium';
  }

  function writeSse(res: Response, event: string, data: Record<string, unknown>) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  async function streamOpenAICompatible(
    res: Response,
    params: {
      url: string;
      apiKey: string;
      model: string;
      systemInstruction: string;
      messages: ChatRequestBody['messages'];
      vendorLabel: string;
    }
  ): Promise<void> {
    const upstreamRes = await fetch(params.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        stream: true,
        messages: [
          { role: 'system', content: params.systemInstruction },
          ...params.messages.slice(-14).map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content,
          })),
        ],
      }),
    });

    if (!upstreamRes.ok || !upstreamRes.body) {
      const errTxt = await upstreamRes.text();
      writeSse(res, 'error', { message: `${params.vendorLabel} error: ${errTxt.slice(0, 220)}` });
      res.end();
      return;
    }

    const reader = upstreamRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (dataStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(dataStr) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) writeSse(res, 'delta', { text: delta });
        } catch {
          // skip malformed chunk
        }
      }
    }
    writeSse(res, 'done', { sources: [], places: [], calculations: [], proposedActions: [] });
    res.end();
  }

  async function streamAnthropicModel(
    res: Response,
    params: {
      apiKey: string;
      model: string;
      systemInstruction: string;
      messages: ChatRequestBody['messages'];
    }
  ): Promise<void> {
    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': params.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: params.model,
        max_tokens: 1400,
        system: params.systemInstruction,
        stream: true,
        messages: params.messages.slice(-14).map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
        })),
      }),
    });
    if (!anthropicRes.ok || !anthropicRes.body) {
      const errTxt = await anthropicRes.text();
      writeSse(res, 'error', { message: `Anthropic error: ${errTxt.slice(0, 220)}` });
      res.end();
      return;
    }
    const reader = anthropicRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        try {
          const parsed = JSON.parse(dataStr) as {
            type?: string;
            delta?: { type?: string; text?: string };
          };
          if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
            writeSse(res, 'delta', { text: parsed.delta.text });
          }
        } catch {
          // skip chunk
        }
      }
    }
    writeSse(res, 'done', { sources: [], places: [], calculations: [], proposedActions: [] });
    res.end();
  }

  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    const body = req.body as Partial<ChatRequestBody>;
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    if (rawMessages.length === 0) {
      res.status(400).json({ error: 'At least one message is required.' });
      return;
    }

    const provider: AIProviderId = body.provider || 'gemini_fast';
    const customModel =
      body.customModel &&
      typeof body.customModel === 'object' &&
      VALID_CUSTOM_VENDORS.has(body.customModel.vendor)
        ? {
            vendor: body.customModel.vendor,
            modelId: sanitizeModelId(body.customModel.modelId),
          }
        : null;
    const mode: RamMode = body.mode && VALID_MODES.has(body.mode) ? body.mode : 'idea';
    const language: LanguageStyle =
      body.language && VALID_LANGUAGES.has(body.language) ? body.language : 'english';
    const depth: ReasoningDepth =
      body.depth && VALID_DEPTHS.has(body.depth) ? body.depth : 'low';
    const useSevenStep = Boolean(body.useSevenStep);
    const attachments = Array.isArray(body.attachments) ? body.attachments : [];
    const memories = Array.isArray(body.memories)
      ? body.memories
          .filter((m) => m && typeof m.title === 'string' && typeof m.content === 'string')
          .slice(0, 30)
      : [];

    const systemInstruction = buildSystemInstruction({
      mode,
      language,
      useSevenStep,
      memories,
      tasksSummary: typeof body.tasksSummary === 'string' ? body.tasksSummary.slice(0, 2000) : '',
      projectContext:
        typeof body.projectContext === 'string' ? body.projectContext.slice(0, 2000) : '',
      previousConversationsSummary:
        typeof body.previousConversationsSummary === 'string'
          ? body.previousConversationsSummary.slice(0, 6800)
          : '',
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    try {
      // Dynamic custom model routing (supports adding any model ID at any time)
      if (customModel) {
        if (!customModel.modelId) {
          writeSse(res, 'error', { message: 'Invalid model ID format.' });
          res.end();
          return;
        }

        if (customModel.vendor === 'openai') {
          const apiKey = process.env.OPENAI_API_KEY?.trim();
          if (!apiKey) {
            writeSse(res, 'error', {
              message:
                'OpenAI is not connected yet. Add OPENAI_API_KEY in Settings > Secrets, or switch back to Gemini Fast.',
            });
            res.end();
            return;
          }
          await streamOpenAICompatible(res, {
            url: 'https://api.openai.com/v1/chat/completions',
            apiKey,
            model: customModel.modelId,
            systemInstruction,
            messages: rawMessages,
            vendorLabel: 'OpenAI',
          });
          return;
        }

        if (customModel.vendor === 'anthropic') {
          const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
          if (!apiKey) {
            writeSse(res, 'error', {
              message:
                'Claude is not connected yet. Add ANTHROPIC_API_KEY in Settings > Secrets, or switch back to Gemini Fast.',
            });
            res.end();
            return;
          }
          await streamAnthropicModel(res, {
            apiKey,
            model: customModel.modelId,
            systemInstruction,
            messages: rawMessages,
          });
          return;
        }

        if (customModel.vendor === 'custom_openai_compatible') {
          const baseUrl = getSafeCustomBaseUrl();
          const apiKey = process.env.CUSTOM_AI_API_KEY?.trim();
          if (!baseUrl || !apiKey) {
            writeSse(res, 'error', {
              message:
                'Custom endpoint is not connected yet. Add a public HTTPS CUSTOM_AI_BASE_URL and CUSTOM_AI_API_KEY in Settings > Secrets.',
            });
            res.end();
            return;
          }
          await streamOpenAICompatible(res, {
            url: `${baseUrl}/chat/completions`,
            apiKey,
            model: customModel.modelId,
            systemInstruction,
            messages: rawMessages,
            vendorLabel: 'Custom Model',
          });
          return;
        }

        // customModel.vendor === 'gemini'
        const conversationSteps = buildConversationInput(rawMessages, attachments);
        const supportsThinking =
          /flash-lite|helium|hydrogen|gemini-2\.5|gemini-3|gemini-4/i.test(customModel.modelId);
        const requestPayload: Record<string, unknown> = {
          model: customModel.modelId,
          input: conversationSteps as never,
          system_instruction: systemInstruction,
          stream: true,
          store: false,
        };
        if (supportsThinking) {
          requestPayload.generation_config = {
            thinking_level:
              customModel.modelId === 'gemini-3.5-flash-lite'
                ? 'minimal'
                : depth,
          };
        }
        const stream = await ai.interactions.create(requestPayload as never);
        for await (const event of stream as unknown as AsyncIterable<{
          event_type?: string;
          delta?: { type?: string; text?: string };
        }>) {
          if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
            writeSse(res, 'delta', { text: event.delta.text });
          }
        }
        writeSse(res, 'done', { sources: [], places: [], calculations: [], proposedActions: [] });
        res.end();
        return;
      }

      // Built-in OpenAI ChatGPT streaming
      if (provider === 'openai_chatgpt') {
        const apiKey = process.env.OPENAI_API_KEY?.trim();
        if (!apiKey) {
          writeSse(res, 'error', {
            message:
              'ChatGPT is not connected yet. Add OPENAI_API_KEY in Settings > Secrets, or switch back to Gemini Fast.',
          });
          res.end();
          return;
        }
        await streamOpenAICompatible(res, {
          url: 'https://api.openai.com/v1/chat/completions',
          apiKey,
          model: 'gpt-4o-mini',
          systemInstruction,
          messages: rawMessages,
          vendorLabel: 'OpenAI',
        });
        return;
      }

      // Built-in Anthropic Claude streaming
      if (provider === 'anthropic_claude') {
        const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
        if (!apiKey) {
          writeSse(res, 'error', {
            message:
              'Claude is not connected yet. Add ANTHROPIC_API_KEY in Settings > Secrets, or switch back to Gemini Fast.',
          });
          res.end();
          return;
        }
        await streamAnthropicModel(res, {
          apiKey,
          model: 'claude-3-5-haiku-latest',
          systemInstruction,
          messages: rawMessages,
        });
        return;
      }

      // Default: Ultra-fast streaming via Gemini Interactions API
      const model = resolveGeminiModel(provider);
      const effectiveThinking =
        model === 'gemini-3.5-flash-lite'
          ? 'minimal'
          : model === 'gemini-4-hydrogen' && depth === 'low'
          ? 'low'
          : depth;

      const conversationSteps = buildConversationInput(rawMessages, attachments);
      const stream = await ai.interactions.create({
        model,
        input: conversationSteps as never,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: effectiveThinking,
        },
        stream: true,
        store: false,
      });

      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
          writeSse(res, 'delta', { text: event.delta.text });
        }
      }

      writeSse(res, 'done', { sources: [], places: [], calculations: [], proposedActions: [] });
      res.end();
    } catch (err) {
      const friendly = getFriendlyApiError(err);
      writeSse(res, 'error', { message: friendly.message });
      res.end();
    }
  });

  app.post('/api/calculate', (req: Request, res: Response) => {
    const expr = typeof req.body?.expression === 'string' ? req.body.expression : '';
    try {
      const result = safeCalculate(expr);
      res.json({ expression: expr.trim(), result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid mathematical expression.',
      });
    }
  });

  app.post('/api/transcribe', async (req: Request, res: Response) => {
    try {
      const data = typeof req.body?.data === 'string' ? req.body.data : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
      if (!data) {
        res.status(400).json({ error: 'Audio data is required.' });
        return;
      }

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: 'Transcribe this audio accurately in plain text.',
          },
        ],
        store: false,
      });

      res.json({ text: interaction.output_text ?? '' });
    } catch (err) {
      const friendly = getFriendlyApiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    try {
      const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
      const cleaned = rawText
        .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
        .replace(/\$\$[\s\S]*?\$\$/g, ' Equation omitted. ')
        .replace(/[#*_`>~]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1200);

      if (!cleaned) {
        res.status(400).json({ error: 'Text is required for speech output.' });
        return;
      }

      const voice: VoicePersona =
        typeof req.body?.voice === 'string' && VALID_VOICES.has(req.body.voice as VoicePersona)
          ? (req.body.voice as VoicePersona)
          : 'Charon';

      const requestedLang: LanguageStyle =
        typeof req.body?.language === 'string' &&
        VALID_LANGUAGES.has(req.body.language as LanguageStyle)
          ? (req.body.language as LanguageStyle)
          : 'english';

      const speechLanguage =
        requestedLang === 'telugu'
          ? 'te-IN'
          : requestedLang === 'telugu_english'
          ? 'en-IN'
          : 'en-US';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: cleaned,
            annotations: [
              {
                type: 'speech_metadata',
                style: VOICE_TTS_STYLE[voice],
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: speechLanguage,
              voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'No audio was returned by the speech service.' });
        return;
      }

      res.json({
        data: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const friendly = getFriendlyApiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<ChatRequestBody>;
      const rawMessages = Array.isArray(body.messages) ? body.messages : [];
      if (rawMessages.length === 0) {
        res.status(400).json({ error: 'At least one message is required.' });
        return;
      }

      const mode: RamMode = body.mode && VALID_MODES.has(body.mode) ? body.mode : 'idea';
      const language: LanguageStyle =
        body.language && VALID_LANGUAGES.has(body.language) ? body.language : 'english';
      const depth: ReasoningDepth =
        body.depth && VALID_DEPTHS.has(body.depth) ? body.depth : 'medium';
      const toolMode: ToolMode =
        body.toolMode && VALID_TOOL_MODES.has(body.toolMode) ? body.toolMode : 'web_search';
      const useSevenStep = Boolean(body.useSevenStep);
      const attachments = Array.isArray(body.attachments) ? body.attachments : [];
      const memories = Array.isArray(body.memories)
        ? body.memories
            .filter((m) => m && typeof m.title === 'string' && typeof m.content === 'string')
            .slice(0, 30)
        : [];

      const systemInstruction = buildSystemInstruction({
        mode,
        language,
        useSevenStep,
        memories,
        tasksSummary: typeof body.tasksSummary === 'string' ? body.tasksSummary.slice(0, 2000) : '',
        projectContext:
          typeof body.projectContext === 'string' ? body.projectContext.slice(0, 2000) : '',
        previousConversationsSummary:
          typeof body.previousConversationsSummary === 'string'
            ? body.previousConversationsSummary.slice(0, 6500)
            : '',
      });

      const tools: Array<Record<string, unknown>> = [];
      if (toolMode === 'maps') {
        const mapsTool: Record<string, unknown> = { type: 'google_maps' };
        if (
          body.userCoords &&
          typeof body.userCoords.latitude === 'number' &&
          typeof body.userCoords.longitude === 'number'
        ) {
          mapsTool.latitude = body.userCoords.latitude;
          mapsTool.longitude = body.userCoords.longitude;
        }
        tools.push(mapsTool);
      } else {
        if (toolMode === 'web_search') {
          tools.push({ type: 'google_search' });
        }
        tools.push(...CUSTOM_FUNCTION_TOOLS);
      }

      const conversationSteps = buildConversationInput(rawMessages, attachments);
      const calculations: Array<{ expression: string; result: string }> = [];
      const proposedActions: ProposedAction[] = [];
      const allSources = new Map<string, GroundedSource>();
      const allPlaces = new Map<string, GroundedPlace>();

      let rollingInput = conversationSteps;
      let finalText = '';

      const customGeminiModel =
        body.customModel?.vendor === 'gemini' ? sanitizeModelId(body.customModel.modelId) : null;
      const selectedModel = customGeminiModel || resolveGeminiModel(body.provider);
      const effectiveDepth =
        selectedModel === 'gemini-3.5-flash-lite' && depth === 'low' ? 'minimal' : depth;

      for (let round = 0; round < 4; round++) {
        const interaction = await ai.interactions.create({
          model: selectedModel,
          input: rollingInput as never,
          system_instruction: systemInstruction,
          tools: tools as never,
          generation_config: {
            thinking_level: effectiveDepth,
          },
          store: false,
        });

        const extracted = extractSourcesAndPlaces(interaction);
        for (const s of extracted.sources) allSources.set(s.url, s);
        for (const p of extracted.places) allPlaces.set(p.url, p);

        if (interaction.output_text) {
          finalText = interaction.output_text;
        }

        const steps = (interaction.steps ?? []) as Array<Record<string, unknown>>;
        const functionCalls = steps.filter((step) => step.type === 'function_call');

        if (functionCalls.length === 0) {
          break;
        }

        const resultSteps: Array<Record<string, unknown>> = [];
        for (const call of functionCalls) {
          const callId = typeof call.id === 'string' ? call.id : randomUUID();
          const name = typeof call.name === 'string' ? call.name : '';
          const args = (call.arguments ?? {}) as Record<string, unknown>;

          if (name === 'calculate_expression') {
            const expr = typeof args.expression === 'string' ? args.expression : '';
            try {
              const result = safeCalculate(expr);
              calculations.push({ expression: expr, result });
              resultSteps.push({
                type: 'function_result',
                call_id: callId,
                name,
                result: JSON.stringify({ status: 'ok', expression: expr, result }),
              });
            } catch (calcErr) {
              resultSteps.push({
                type: 'function_result',
                call_id: callId,
                name,
                result: JSON.stringify({
                  status: 'error',
                  error: calcErr instanceof Error ? calcErr.message : 'Invalid expression',
                }),
              });
            }
          } else if (name === 'propose_save_memory') {
            const category = typeof args.category === 'string' ? args.category : 'interests';
            const title = typeof args.title === 'string' ? args.title.slice(0, 100) : 'Untitled note';
            const content = typeof args.content === 'string' ? args.content.slice(0, 400) : '';
            proposedActions.push({
              id: randomUUID(),
              type: 'save_memory',
              status: 'pending',
              payload: { category, title, content },
            });
            resultSteps.push({
              type: 'function_result',
              call_id: callId,
              name,
              result: JSON.stringify({
                status: 'awaiting_user_confirmation',
                note: 'Memory proposal surfaced to the user with Save and Dismiss buttons.',
              }),
            });
          } else if (name === 'propose_create_task') {
            const title = typeof args.title === 'string' ? args.title.slice(0, 140) : 'New task';
            const notes = typeof args.notes === 'string' ? args.notes.slice(0, 400) : '';
            const category = typeof args.category === 'string' ? args.category : 'Research';
            const priority = typeof args.priority === 'string' ? args.priority : 'Medium';
            const dueDate = typeof args.dueDate === 'string' ? args.dueDate : '';
            proposedActions.push({
              id: randomUUID(),
              type: 'create_task',
              status: 'pending',
              payload: { title, notes, category, priority, dueDate },
            });
            resultSteps.push({
              type: 'function_result',
              call_id: callId,
              name,
              result: JSON.stringify({
                status: 'awaiting_user_confirmation',
                note: 'Task proposal surfaced to the user for confirmation.',
              }),
            });
          } else if (name === 'propose_draft_message') {
            const recipient =
              typeof args.recipient === 'string' ? args.recipient.slice(0, 80) : 'Recipient';
            const phoneNumber =
              typeof args.phoneNumber === 'string'
                ? args.phoneNumber.replace(/\D/g, '').slice(0, 18)
                : '';
            const message = typeof args.message === 'string' ? args.message.slice(0, 2000) : '';
            proposedActions.push({
              id: randomUUID(),
              type: 'draft_message',
              status: 'pending',
              payload: { recipient, phoneNumber, message },
            });
            resultSteps.push({
              type: 'function_result',
              call_id: callId,
              name,
              result: JSON.stringify({
                status: 'draft_ready_for_confirmation',
                note: 'Draft prepared for manual review and optional WhatsApp Web opening. No message was sent.',
              }),
            });
          } else {
            resultSteps.push({
              type: 'function_result',
              call_id: callId,
              name,
              result: JSON.stringify({ status: 'unsupported_tool' }),
            });
          }
        }

        rollingInput = [...rollingInput, ...steps, ...resultSteps];
      }

      res.json({
        text: finalText || 'I processed your request—please let me know if you want to explore further.',
        sources: Array.from(allSources.values()),
        places: Array.from(allPlaces.values()),
        calculations,
        proposedActions,
      });
    } catch (err) {
      const friendly = getFriendlyApiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  const server = http.createServer(app);
  setupLiveVoiceWebSocket(server);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`RAM server & Live Voice WS listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RAM server:', err);
  process.exit(1);
});
