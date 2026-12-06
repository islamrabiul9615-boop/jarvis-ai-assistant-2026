export type LanguageMode = 'hinglish' | 'hindi' | 'english';

export type VoiceEngine = 'neural' | 'browser';

export type NeuralVoiceName = 'Charon' | 'Fenrir' | 'Kore' | 'Puck' | 'Zephyr';

export type AssistantPhase =
  | 'idle'
  | 'wake_standby'
  | 'listening'
  | 'recording'
  | 'thinking'
  | 'speaking';

export type ActionType =
  | 'open_android_app'
  | 'control_device'
  | 'set_timer_or_reminder';

export type ActionExecutionStatus =
  | 'pending_permission'
  | 'executed'
  | 'failed'
  | 'dismissed';

export interface JarvisAction {
  id: string;
  type: ActionType;
  label: string;
  args: Record<string, unknown>;
  status: ActionExecutionStatus;
  resultMessage?: string;
  intentUrl?: string;
  fallbackUrl?: string;
  requiresConfirmation?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  language: LanguageMode;
  actions?: JarvisAction[];
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface ActiveTimer {
  id: string;
  title: string;
  totalSeconds: number;
  remainingSeconds: number;
  createdAt: number;
  completed: boolean;
}

export interface PermissionMatrix {
  autoOpenApps: boolean;
  autoControlHardware: boolean;
  autoCallsAndSms: boolean;
  autoTimers: boolean;
  keepScreenAwake: boolean;
  wakeWordEnabled: boolean;
}

export interface DeviceLiveState {
  torchOn: boolean;
  torchSupported: boolean | null;
  wakeLockActive: boolean;
  screenDimLevel: number; // 0 (full bright) to 70 (dimmed)
  volumeLevel: number; // 0 to 100
  batteryLevel: number | null;
  batteryCharging: boolean | null;
  micPermission: PermissionState | 'unsupported' | 'unknown';
  notificationPermission: NotificationPermission | 'unsupported';
  locationPermission: PermissionState | 'unsupported' | 'unknown';
  lastLocation: { lat: number; lng: number } | null;
  isAndroid: boolean;
}

export interface AssistantSettings {
  language: LanguageMode;
  wakePhrase: string;
  voiceEngine: VoiceEngine;
  neuralVoice: NeuralVoiceName;
  autoSpeak: boolean;
  speechRate: number;
  permissions: PermissionMatrix;
}
