export type RamMode =
  | 'idea'
  | 'science'
  | 'startup'
  | 'engineering'
  | 'philosophy'
  | 'assistant';

export type LanguageStyle = 'english' | 'telugu' | 'telugu_english';

export type BuiltinProviderId =
  | 'gemini_fast'
  | 'gemini_helium'
  | 'gemini_hydrogen'
  | 'openai_chatgpt'
  | 'anthropic_claude';

export type AIProviderId = BuiltinProviderId | (string & {});

export type CustomModelVendor =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'custom_openai_compatible';

export interface CustomModelConfig {
  id: string;
  label: string;
  vendor: CustomModelVendor;
  modelId: string;
  note?: string;
  createdAt: string;
}

export interface VendorStatusInfo {
  configured: boolean;
  label: string;
  envHint: string;
}

export type VendorStatusMap = Record<CustomModelVendor, VendorStatusInfo>;

export interface AIProviderStatus {
  id: AIProviderId;
  label: string;
  vendor: string;
  vendorKey?: CustomModelVendor;
  modelId?: string;
  configured: boolean;
  note: string;
  isCustom?: boolean;
}

export type VoicePersona =
  | 'Charon'
  | 'Orus'
  | 'Fenrir'
  | 'Puck'
  | 'Zephyr'
  | 'Kore'
  | 'Aoede'
  | 'Leda';

export type VoiceGender = 'male' | 'female';

export type DeviceActionType =
  | 'open_url'
  | 'web_search'
  | 'open_app'
  | 'call_phone'
  | 'send_sms'
  | 'send_whatsapp'
  | 'set_timer'
  | 'add_calendar_event'
  | 'check_battery'
  | 'check_location'
  | 'open_camera';

export interface DeviceActionProposal {
  id: string;
  action: DeviceActionType;
  label: string;
  description: string;
  requiresConfirmation: boolean;
  status: 'pending' | 'completed' | 'dismissed' | 'failed';
  payload: Record<string, string>;
  resultMessage?: string;
}

export interface PrivacySettings {
  wakeWordEnabled: boolean;
  injectMemoryInVoice: boolean;
  requireActionConfirmation: boolean;
  allowCameraAccess: boolean;
  allowLocationAccess: boolean;
  preferredVoice: VoicePersona;
  preferredLanguage: LanguageStyle;
  rememberPreviousChats?: boolean;
  notificationsEnabled?: boolean;
  reminderChimeEnabled?: boolean;
}

export interface LiveTranscriptItem {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  createdAt: string;
}

export type ReasoningDepth = 'low' | 'medium' | 'high';

export type ToolMode = 'none' | 'web_search' | 'maps';

export type MemoryCategory =
  | 'learning'
  | 'goals'
  | 'projects'
  | 'preferences'
  | 'decisions'
  | 'interests';

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  enabled: boolean;
  updatedAt: string;
}

export type TaskCategory = 'Learning' | 'Startup' | 'Research' | 'Personal';
export type TaskPriority = 'Low' | 'Medium' | 'High';

export interface TaskItem {
  id: string;
  title: string;
  notes: string;
  category: TaskCategory;
  priority: TaskPriority;
  dueDate: string; // YYYY-MM-DD or ''
  completed: boolean;
  createdAt: string;
}

export type ProjectKind = 'startup' | 'learning';
export type ProjectStatus = 'Exploring' | 'Designing' | 'Building' | 'Paused' | 'Completed';

export interface ProjectItem {
  id: string;
  kind: ProjectKind;
  name: string;
  summary: string;
  status: ProjectStatus;
  focusAreas: string[];
  nextStep: string;
  notes: string;
  updatedAt: string;
}

export interface GroundedSource {
  url: string;
  title?: string;
}

export interface GroundedPlace {
  name?: string;
  url: string;
  snippet?: string;
}

export interface ProposedAction {
  id: string;
  type: 'save_memory' | 'create_task' | 'draft_message';
  status: 'pending' | 'accepted' | 'dismissed';
  payload: Record<string, string>;
}

export interface AttachmentPayload {
  id: string;
  name: string;
  mimeType: string;
  kind: 'image' | 'pdf' | 'audio' | 'text';
  data?: string; // base64 for binary (image/pdf/audio)
  textContent?: string; // plain text for csv/md/code/json/txt
  sizeBytes: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  mode?: RamMode;
  sources?: GroundedSource[];
  places?: GroundedPlace[];
  calculations?: Array<{ expression: string; result: string }>;
  proposedActions?: ProposedAction[];
  attachments?: Array<{ name: string; kind: AttachmentPayload['kind']; mimeType: string }>;
  error?: boolean;
}

export type ConversationSource = 'ram' | 'chatgpt' | 'gemini' | 'claude' | 'custom';

export interface Conversation {
  id: string;
  title: string;
  kind?: 'chat' | 'voice';
  source?: ConversationSource;
  externalId?: string;
  aiModelLabel?: string;
  mode: RamMode;
  messages: ChatMessage[];
  updatedAt: string;
  projectContext?: string;
}

export interface CalcHistoryItem {
  id: string;
  expression: string;
  result: string;
  createdAt: string;
}

export interface ChatRequestBody {
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
  }>;
  attachments?: AttachmentPayload[];
  mode: RamMode;
  language: LanguageStyle;
  depth: ReasoningDepth;
  toolMode: ToolMode;
  provider?: AIProviderId;
  customModel?: {
    vendor: CustomModelVendor;
    modelId: string;
    label?: string;
  };
  useSevenStep: boolean;
  userCoords?: { latitude: number; longitude: number };
  memories: Array<{ category: string; title: string; content: string }>;
  tasksSummary?: string;
  projectContext?: string;
  previousConversationsSummary?: string;
}

export interface ChatResponseBody {
  text: string;
  sources: GroundedSource[];
  places: GroundedPlace[];
  calculations: Array<{ expression: string; result: string }>;
  proposedActions: ProposedAction[];
}
