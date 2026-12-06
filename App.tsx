import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  History,
  MessageSquarePlus,
  Mic,
  MicOff,
  Radio,
  Send,
  Settings,
  Sliders,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ActiveTimer,
  ActionType,
  AssistantPhase,
  AssistantSettings,
  ChatMessage,
  ChatSession,
  DeviceLiveState,
  JarvisAction,
  LanguageMode,
  PermissionMatrix,
} from './types/jarvis';
import { JarvisOrb } from './components/JarvisOrb';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ActionCard } from './components/ActionCard';
import { DeviceControlsView } from './components/DeviceControlsView';
import { HistoryView } from './components/HistoryView';
import { SetupPermissionsView } from './components/SetupPermissionsView';
import {
  ANDROID_SETTINGS_INTENTS,
  isAndroidDevice,
  launchUriSafely,
  resolveAndroidApp,
} from './services/androidIntents';
import {
  playActionAck,
  playTimerAlarm,
  requestCurrentLocation,
  requestNotificationPermission,
  sendLocalNotification,
  setFlashlight,
  setScreenWakeLock,
  shareOrCopyText,
  subscribeBattery,
  triggerVibration,
  updateAndroidMediaSession,
} from './services/deviceBridge';
import { jarvisTTS } from './services/ttsService';
import { useVoiceEngine } from './hooks/useVoiceEngine';
import { usePWAInstall } from './hooks/usePWAInstall';

type NavTab = 'assistant' | 'controls' | 'history' | 'setup';

const STORAGE_SESSIONS_KEY = 'jarvis_sessions_v1';
const STORAGE_SETTINGS_KEY = 'jarvis_settings_v1';

const DEFAULT_SETTINGS: AssistantSettings = {
  language: 'hinglish',
  wakePhrase: 'Hey Jarvis',
  voiceEngine: 'neural',
  neuralVoice: 'Charon',
  autoSpeak: true,
  speechRate: 1.0,
  permissions: {
    autoOpenApps: false,
    autoControlHardware: true,
    autoCallsAndSms: false,
    autoTimers: true,
    keepScreenAwake: false,
    wakeWordEnabled: false,
  },
};

const QUICK_PROMPTS: Record<LanguageMode, string[]> = {
  hinglish: [
    'YouTube par Lo-Fi music kholo',
    'Battery kitni hai aur device check karo',
    '2 minute ka chai timer lagao',
    'WhatsApp open karo',
  ],
  hindi: [
    'आज का दिन प्लान करने में मदद करो',
    'यूट्यूब खोलो',
    '१ मिनट का टाइमर लगाओ',
    'बैटरी की स्थिति बताओ',
  ],
  english: [
    'Open Google Maps to nearest coffee shop',
    'Set a 2 minute focus timer',
    'Check my battery status',
    'Turn on the flashlight',
  ],
};

function createSession(): ChatSession {
  const now = Date.now();
  return {
    id: `sess_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Conversation',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function loadInitialSettings(): AssistantSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AssistantSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      permissions: {
        ...DEFAULT_SETTINGS.permissions,
        ...(parsed.permissions || {}),
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadInitialSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_SESSIONS_KEY);
    if (!raw) return [createSession()];
    const parsed = JSON.parse(raw) as ChatSession[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [createSession()];
    return parsed;
  } catch {
    return [createSession()];
  }
}

function formatMessageTime(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('assistant');
  const [settings, setSettings] = useState<AssistantSettings>(loadInitialSettings);
  const [sessions, setSessions] = useState<ChatSession[]>(loadInitialSessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => loadInitialSessions()[0]?.id || ''
  );

  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [ttsLevel, setTtsLevel] = useState(0);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [timers, setTimers] = useState<ActiveTimer[]>([]);

  const [deviceState, setDeviceState] = useState<DeviceLiveState>(() => ({
    torchOn: false,
    torchSupported: null,
    wakeLockActive: false,
    screenDimLevel: 0,
    volumeLevel: 85,
    batteryLevel: null,
    batteryCharging: null,
    micPermission: 'unknown',
    notificationPermission:
      typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission
        : 'unsupported',
    locationPermission: 'unknown',
    lastLocation: null,
    isAndroid: isAndroidDevice(),
  }));

  const { isInstallable, isIOS } = usePWAInstall();
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const noticeTimeoutRef = useRef<number | null>(null);

  const activeSession = useMemo(() => {
    return sessions.find((s) => s.id === activeSessionId) || sessions[0];
  }, [sessions, activeSessionId]);

  useEffect(() => {
    if (activeSession && activeSession.id !== activeSessionId) {
      setActiveSessionId(activeSession.id);
    }
  }, [activeSession, activeSessionId]);

  // Persist sessions & settings locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(sessions.slice(0, 40)));
    } catch {
      // ignore storage quota errors
    }
  }, [sessions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  const showNotice = useCallback((kind: 'info' | 'error', text: string) => {
    setNotice({ kind, text });
    if (noticeTimeoutRef.current !== null) {
      window.clearTimeout(noticeTimeoutRef.current);
    }
    noticeTimeoutRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 5500);
  }, []);

  // Scroll chat to newest message
  useEffect(() => {
    if (activeTab === 'assistant' && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [activeSession?.messages.length, isThinking, activeTab]);

  // Subscribe to real Battery API + initial browser permission states
  useEffect(() => {
    let unsubBattery: (() => void) | undefined;
    subscribeBattery(({ level, charging }) => {
      setDeviceState((prev) => ({
        ...prev,
        batteryLevel: level,
        batteryCharging: charging,
      }));
    }).then((fn) => {
      unsubBattery = fn;
    });

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          setDeviceState((p) => ({ ...p, micPermission: status.state }));
          status.onchange = () =>
            setDeviceState((p) => ({ ...p, micPermission: status.state }));
        })
        .catch(() => {});

      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          setDeviceState((p) => ({ ...p, locationPermission: status.state }));
          status.onchange = () =>
            setDeviceState((p) => ({ ...p, locationPermission: status.state }));
        })
        .catch(() => {});
    }

    return () => {
      unsubBattery?.();
    };
  }, []);

  // Sync Screen Wake Lock preference + re-acquire when returning to foreground on Android
  useEffect(() => {
    let cancelled = false;
    const syncWake = async () => {
      if (settings.permissions.keepScreenAwake) {
        const res = await setScreenWakeLock(true, () => {
          setDeviceState((p) => ({ ...p, wakeLockActive: false }));
        });
        if (!cancelled) {
          setDeviceState((p) => ({ ...p, wakeLockActive: res.active }));
        }
      } else {
        await setScreenWakeLock(false);
        if (!cancelled) {
          setDeviceState((p) => ({ ...p, wakeLockActive: false }));
        }
      }
    };
    syncWake();

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && settings.permissions.keepScreenAwake) {
        syncWake();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [settings.permissions.keepScreenAwake]);

  // Real countdown timer interval
  useEffect(() => {
    if (timers.every((t) => t.completed)) return;
    const interval = window.setInterval(() => {
      setTimers((prev) =>
        prev.map((timer) => {
          if (timer.completed) return timer;
          const next = timer.remainingSeconds - 1;
          if (next <= 0) {
            playTimerAlarm();
            triggerVibration([180, 100, 180, 100, 260]);
            sendLocalNotification('JARVIS Timer Complete', timer.title);
            showNotice('info', `Timer completed: ${timer.title}`);
            return { ...timer, remainingSeconds: 0, completed: true };
          }
          return { ...timer, remainingSeconds: next };
        })
      );
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timers, showNotice]);

  // Speak helper
  const speakResponse = useCallback(
    (text: string, langOverride?: LanguageMode) => {
      jarvisTTS.speak({
        text,
        language: langOverride || settings.language,
        engine: settings.voiceEngine,
        neuralVoice: settings.neuralVoice,
        volume: deviceState.volumeLevel,
        rate: settings.speechRate,
        onStart: () => {
          setIsSpeaking(true);
          updateAndroidMediaSession('Speaking');
        },
        onLevel: (lvl) => setTtsLevel(lvl),
        onEnd: () => {
          setIsSpeaking(false);
          setTtsLevel(0);
          updateAndroidMediaSession('Ready');
        },
        onError: (msg) => {
          showNotice('info', msg);
        },
      });
    },
    [
      settings.language,
      settings.voiceEngine,
      settings.neuralVoice,
      settings.speechRate,
      deviceState.volumeLevel,
      showNotice,
    ]
  );

  // Update a specific action inside a session message
  const updateActionInSession = useCallback(
    (sessionId: string, messageId: string, actionId: string, patch: Partial<JarvisAction>) => {
      setSessions((prev) =>
        prev.map((sess) => {
          if (sess.id !== sessionId) return sess;
          return {
            ...sess,
            messages: sess.messages.map((msg) => {
              if (msg.id !== messageId || !msg.actions) return msg;
              return {
                ...msg,
                actions: msg.actions.map((act) =>
                  act.id === actionId ? { ...act, ...patch } : act
                ),
              };
            }),
          };
        })
      );
    },
    []
  );

  // Real Android / Device Action Executor
  const executeJarvisAction = useCallback(
    async (
      action: JarvisAction,
      sessionId?: string,
      messageId?: string
    ): Promise<Partial<JarvisAction>> => {
      playActionAck();
      let result: Partial<JarvisAction> = {
        status: 'executed',
        resultMessage: 'Done',
      };

      if (action.type === 'open_android_app') {
        const appName = String(action.args.appName || 'chrome');
        const query = action.args.query ? String(action.args.query) : undefined;
        const recipient = action.args.recipient ? String(action.args.recipient) : undefined;
        const resolved = resolveAndroidApp(appName, query, recipient);
        const launchTarget = deviceState.isAndroid
          ? resolved.intentUrl
          : resolved.fallbackUrl || resolved.intentUrl;

        const launched = launchUriSafely(launchTarget, !deviceState.isAndroid);
        result = {
          status: launched ? 'executed' : 'failed',
          intentUrl: resolved.intentUrl,
          fallbackUrl: resolved.fallbackUrl,
          resultMessage: deviceState.isAndroid
            ? `Dispatched Android intent for ${resolved.displayName}.`
            : resolved.fallbackUrl
            ? `Opened ${resolved.displayName} web link (Android intent ready on mobile).`
            : `Android native intent prepared (${resolved.displayName} requires an Android phone).`,
        };
      } else if (action.type === 'set_timer_or_reminder') {
        const title = String(action.args.title || 'JARVIS Timer');
        const duration = Math.max(5, Math.min(86400, Number(action.args.durationSeconds || 60)));
        const newTimer: ActiveTimer = {
          id: `tmr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title,
          totalSeconds: duration,
          remainingSeconds: duration,
          createdAt: Date.now(),
          completed: false,
        };
        setTimers((prev) => [newTimer, ...prev]);
        result = {
          status: 'executed',
          resultMessage: `Countdown active for ${duration}s.`,
        };
      } else if (action.type === 'control_device') {
        const act = String(action.args.action || '');
        const value = action.args.value !== undefined ? String(action.args.value) : '';
        const bodyMsg = action.args.message !== undefined ? String(action.args.message) : '';

        if (act === 'flashlight_on' || act === 'flashlight_off' || act === 'flashlight_toggle') {
          const target =
            act === 'flashlight_toggle' ? !deviceState.torchOn : act === 'flashlight_on';
          const res = await setFlashlight(target);
          setDeviceState((p) => ({
            ...p,
            torchOn: res.active,
            torchSupported: res.supported,
          }));
          result = {
            status: res.ok ? 'executed' : 'failed',
            resultMessage: res.message,
          };
        } else if (act === 'wake_lock_on' || act === 'wake_lock_off') {
          const enable = act === 'wake_lock_on';
          const res = await setScreenWakeLock(enable, () =>
            setDeviceState((p) => ({ ...p, wakeLockActive: false }))
          );
          setDeviceState((p) => ({ ...p, wakeLockActive: res.active }));
          setSettings((s) => ({
            ...s,
            permissions: { ...s.permissions, keepScreenAwake: enable && res.active },
          }));
          result = {
            status: res.ok ? 'executed' : 'failed',
            resultMessage: res.message,
          };
        } else if (act === 'vibrate') {
          const res = triggerVibration([80, 50, 120]);
          result = {
            status: res.ok ? 'executed' : 'failed',
            resultMessage: res.message,
          };
        } else if (act === 'battery_status') {
          const msg =
            deviceState.batteryLevel !== null
              ? `Battery at ${deviceState.batteryLevel}%${deviceState.batteryCharging ? ' (charging)' : ''}.`
              : 'Battery API not exposed by this browser.';
          result = {
            status: deviceState.batteryLevel !== null ? 'executed' : 'failed',
            resultMessage: msg,
          };
        } else if (act === 'dim_screen' || act === 'brighten_screen') {
          const parsed = Number(value);
          const nextDim =
            act === 'dim_screen'
              ? Number.isFinite(parsed) && parsed > 0
                ? Math.min(65, parsed)
                : 40
              : 0;
          setDeviceState((p) => ({ ...p, screenDimLevel: nextDim }));
          result = {
            status: 'executed',
            resultMessage: `Display HUD brightness set to ${100 - nextDim}%.`,
          };
        } else if (act === 'set_volume') {
          const parsed = Number(value);
          const nextVol = Number.isFinite(parsed)
            ? Math.max(0, Math.min(100, parsed))
            : 80;
          setDeviceState((p) => ({ ...p, volumeLevel: nextVol }));
          result = {
            status: 'executed',
            resultMessage: `Assistant voice volume set to ${nextVol}%.`,
          };
        } else if (act === 'get_location') {
          const loc = await requestCurrentLocation();
          if (loc.ok && loc.lat !== undefined && loc.lng !== undefined) {
            setDeviceState((p) => ({
              ...p,
              lastLocation: { lat: loc.lat!, lng: loc.lng! },
              locationPermission: 'granted',
            }));
            const mapUrl = `https://www.google.com/maps?q=${loc.lat},${loc.lng}`;
            result = {
              status: 'executed',
              resultMessage: loc.message,
              fallbackUrl: mapUrl,
            };
          } else {
            result = { status: 'failed', resultMessage: loc.message };
          }
        } else if (act === 'share_text') {
          const res = await shareOrCopyText(bodyMsg || value || 'Shared from JARVIS');
          result = { status: res.ok ? 'executed' : 'failed', resultMessage: res.message };
        } else if (act === 'make_call') {
          const num = value.replace(/[^\d+*#]/g, '');
          const href = `tel:${num}`;
          launchUriSafely(href, false);
          result = {
            status: 'executed',
            intentUrl: href,
            resultMessage: num ? `Dialer opened for ${num}.` : 'Opened Phone dialer.',
          };
        } else if (act === 'send_sms') {
          const num = value.replace(/[^\d+]/g, '');
          const href = `sms:${num}${bodyMsg ? `?body=${encodeURIComponent(bodyMsg)}` : ''}`;
          launchUriSafely(href, false);
          result = {
            status: 'executed',
            intentUrl: href,
            resultMessage: 'Opened Messages composer.',
          };
        } else if (act === 'send_email') {
          const href = `mailto:${encodeURIComponent(value)}${
            bodyMsg ? `?body=${encodeURIComponent(bodyMsg)}` : ''
          }`;
          launchUriSafely(href, false);
          result = {
            status: 'executed',
            intentUrl: href,
            resultMessage: 'Opened Email composer.',
          };
        } else if (act in ANDROID_SETTINGS_INTENTS) {
          const intentObj = ANDROID_SETTINGS_INTENTS[act];
          launchUriSafely(intentObj.intentUrl, false);
          result = {
            status: 'executed',
            intentUrl: intentObj.intentUrl,
            resultMessage: `Dispatched Android intent for ${intentObj.label}.`,
          };
        } else {
          result = {
            status: 'failed',
            resultMessage: `Unsupported device action: ${act}`,
          };
        }
      }

      if (sessionId && messageId) {
        updateActionInSession(sessionId, messageId, action.id, result);
      }
      return result;
    },
    [deviceState.isAndroid, deviceState.torchOn, deviceState.batteryLevel, deviceState.batteryCharging, updateActionInSession]
  );

  const shouldAutoExecute = useCallback(
    (type: ActionType, args: Record<string, unknown>): boolean => {
      if (type === 'set_timer_or_reminder') return settings.permissions.autoTimers;
      if (type === 'open_android_app') {
        const app = String(args.appName || '').toLowerCase();
        if (app === 'phone' || app === 'messages' || app === 'call' || app === 'sms') {
          return settings.permissions.autoCallsAndSms;
        }
        return settings.permissions.autoOpenApps;
      }
      if (type === 'control_device') {
        const act = String(args.action || '');
        if (act === 'make_call' || act === 'send_sms' || act === 'send_email') {
          return settings.permissions.autoCallsAndSms;
        }
        if (act === 'battery_status' || act === 'dim_screen' || act === 'brighten_screen' || act === 'set_volume') {
          return true;
        }
        return settings.permissions.autoControlHardware;
      }
      return false;
    },
    [settings.permissions]
  );

  // Send message to server-side Gemini AI + execute/queue Android actions
  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isThinking) return;

      jarvisTTS.stop();
      setIsSpeaking(false);

      const sessionId = activeSession?.id || createSession().id;
      const userMsg: ChatMessage = {
        id: `msg_${Date.now()}_u`,
        role: 'user',
        text,
        timestamp: Date.now(),
        language: settings.language,
      };

      const priorHistory = (activeSession?.messages || [])
        .slice(-12)
        .map((m) => ({ role: m.role, text: m.text }));

      setSessions((prev) =>
        prev.map((sess) => {
          if (sess.id !== sessionId) return sess;
          const isFirst = sess.messages.length === 0;
          return {
            ...sess,
            title: isFirst ? text.slice(0, 42) : sess.title,
            updatedAt: Date.now(),
            messages: [...sess.messages, userMsg],
          };
        })
      );

      setInputText('');
      setIsThinking(true);
      updateAndroidMediaSession('Thinking...');

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            history: priorHistory,
            language: settings.language,
            deviceContext: {
              isAndroid: deviceState.isAndroid,
              batteryLevel: deviceState.batteryLevel,
              batteryCharging: deviceState.batteryCharging,
              torchOn: deviceState.torchOn,
              wakeLockActive: deviceState.wakeLockActive,
              activeTimersCount: timers.filter((t) => !t.completed).length,
              localTime: new Date().toLocaleTimeString(),
            },
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          actions?: {
            id: string;
            type: ActionType;
            label: string;
            args: Record<string, unknown>;
          }[];
          error?: string;
        };

        if (!res.ok) {
          throw new Error(data.error || `Server error (${res.status})`);
        }

        const assistantMsgId = `msg_${Date.now()}_a`;
        const preparedActions: JarvisAction[] = (data.actions || []).map((act) => {
          const auto = shouldAutoExecute(act.type, act.args);
          return {
            id: act.id,
            type: act.type,
            label: act.label,
            args: act.args,
            status: auto ? 'executed' : 'pending_permission',
            requiresConfirmation: !auto,
            resultMessage: auto ? 'Executing...' : 'Tap Allow & Run to authorize this action.',
          };
        });

        const replyText =
          data.reply?.trim() ||
          (settings.language === 'hindi'
            ? 'कमांड तैयार है।'
            : settings.language === 'english'
            ? 'Command ready.'
            : 'Command ready hai.');

        const assistantMsg: ChatMessage = {
          id: assistantMsgId,
          role: 'assistant',
          text: replyText,
          timestamp: Date.now(),
          language: settings.language,
          actions: preparedActions.length > 0 ? preparedActions : undefined,
        };

        setSessions((prev) =>
          prev.map((sess) =>
            sess.id === sessionId
              ? {
                  ...sess,
                  updatedAt: Date.now(),
                  messages: [...sess.messages, assistantMsg],
                }
              : sess
          )
        );

        // Execute pre-approved actions immediately
        for (const action of preparedActions) {
          if (!action.requiresConfirmation) {
            await executeJarvisAction(action, sessionId, assistantMsgId);
          }
        }

        if (settings.autoSpeak) {
          speakResponse(replyText, settings.language);
        }
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to reach JARVIS server. Check your connection.';
        showNotice('error', message);

        const errMsg: ChatMessage = {
          id: `msg_${Date.now()}_err`,
          role: 'assistant',
          text:
            settings.language === 'hindi'
              ? 'क्षमा करें, अभी सर्वर से कनेक्ट करने में समस्या आ रही है।'
              : settings.language === 'english'
              ? 'I ran into a connection issue reaching the AI service.'
              : 'Sorry, abhi AI server se connect karne mein dikkat aa rahi hai.',
          error: message,
          timestamp: Date.now(),
          language: settings.language,
        };

        setSessions((prev) =>
          prev.map((sess) =>
            sess.id === sessionId
              ? { ...sess, updatedAt: Date.now(), messages: [...sess.messages, errMsg] }
              : sess
          )
        );
      } finally {
        setIsThinking(false);
      }
    },
    [
      isThinking,
      activeSession,
      settings.language,
      settings.autoSpeak,
      deviceState,
      timers,
      shouldAutoExecute,
      executeJarvisAction,
      speakResponse,
      showNotice,
    ]
  );

  // Voice Recognition + Continuous "Hey Jarvis" Wake Word Hook
  const voice = useVoiceEngine({
    language: settings.language,
    wakePhrase: settings.wakePhrase,
    wakeWordEnabled: settings.permissions.wakeWordEnabled,
    isBusy: isThinking || isSpeaking,
    onFinalTranscript: (transcript) => {
      setActiveTab('assistant');
      sendMessage(transcript);
    },
    onWakeDetected: () => {
      setActiveTab('assistant');
      showNotice('info', `"${settings.wakePhrase}" detected — listening...`);
    },
    onError: (msg) => {
      showNotice('error', msg);
    },
  });

  const phase: AssistantPhase = isSpeaking
    ? 'speaking'
    : isThinking
    ? 'thinking'
    : voice.isRecordingFallback
    ? 'recording'
    : voice.isListening
    ? 'listening'
    : voice.isWakeStandby
    ? 'wake_standby'
    : 'idle';

  const activeAudioLevel = isSpeaking ? ttsLevel : voice.audioLevel;

  const handleCoreActivate = () => {
    if (isSpeaking) {
      jarvisTTS.stop();
      setIsSpeaking(false);
      setTtsLevel(0);
      return;
    }
    if (isThinking) return;
    voice.toggleListening();
  };

  const handleNewSession = () => {
    const fresh = createSession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setActiveTab('assistant');
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (next.length === 0) {
        const fresh = createSession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (id === activeSessionId) {
        setActiveSessionId(next[0].id);
      }
      return next;
    });
  };

  const handleClearAllSessions = () => {
    const fresh = createSession();
    setSessions([fresh]);
    setActiveSessionId(fresh.id);
    showNotice('info', 'Chat history cleared.');
  };

  const handleToggleTorch = async () => {
    const res = await setFlashlight(!deviceState.torchOn);
    setDeviceState((p) => ({
      ...p,
      torchOn: res.active,
      torchSupported: res.supported,
    }));
    showNotice(res.ok ? 'info' : 'error', res.message);
  };

  const handleToggleWakeLock = async () => {
    const next = !deviceState.wakeLockActive;
    const res = await setScreenWakeLock(next, () =>
      setDeviceState((p) => ({ ...p, wakeLockActive: false }))
    );
    setDeviceState((p) => ({ ...p, wakeLockActive: res.active }));
    setSettings((s) => ({
      ...s,
      permissions: { ...s.permissions, keepScreenAwake: res.active },
    }));
    showNotice(res.ok ? 'info' : 'error', res.message);
  };

  const handleRequestMic = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      showNotice('error', 'Microphone API unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setDeviceState((p) => ({ ...p, micPermission: 'granted' }));
      showNotice('info', 'Microphone permission granted.');
    } catch {
      setDeviceState((p) => ({ ...p, micPermission: 'denied' }));
      showNotice('error', 'Microphone permission denied in browser settings.');
    }
  };

  const handleRequestNotifications = async () => {
    const perm = await requestNotificationPermission();
    setDeviceState((p) => ({ ...p, notificationPermission: perm }));
    showNotice(
      perm === 'granted' ? 'info' : 'error',
      perm === 'granted'
        ? 'Notifications enabled for timers and reminders.'
        : 'Notifications not granted.'
    );
  };

  const handleRequestLocation = async () => {
    const loc = await requestCurrentLocation();
    if (loc.ok && loc.lat !== undefined && loc.lng !== undefined) {
      setDeviceState((p) => ({
        ...p,
        lastLocation: { lat: loc.lat!, lng: loc.lng! },
        locationPermission: 'granted',
      }));
      showNotice('info', loc.message);
    } else {
      showNotice('error', loc.message);
    }
  };

  const handleQuickLaunchApp = (appId: string) => {
    const resolved = resolveAndroidApp(appId);
    const target = deviceState.isAndroid
      ? resolved.intentUrl
      : resolved.fallbackUrl || resolved.intentUrl;
    const ok = launchUriSafely(target, !deviceState.isAndroid);
    showNotice(
      ok ? 'info' : 'error',
      ok ? `Launching ${resolved.displayName}...` : `Unable to open ${resolved.displayName}.`
    );
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    await shareOrCopyText(msg.text);
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'assistant', label: 'Assistant', icon: Radio },
    { id: 'controls', label: 'Controls', icon: Sliders },
    { id: 'history', label: 'History', icon: History },
    { id: 'setup', label: 'Setup', icon: Settings },
  ];

  const activeTimersCount = timers.filter((t) => !t.completed).length;

  return (
    <div className="relative flex min-h-dvh flex-col bg-[#040812] text-slate-100">
      {/* Subtle Night HUD Dimmer Overlay (non-blocking) */}
      {deviceState.screenDimLevel > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 bg-black transition-opacity duration-200"
          style={{ opacity: deviceState.screenDimLevel / 100 }}
        />
      )}

      {/* Subtle ambient top atmospheric radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(14,165,233,0.14),rgba(4,8,18,0)_68%)]"
      />

      <OfflineIndicator />

      {/* Top Navigation Bar — Strict 3-Zone Contract (Compact 52px mobile / 56px desktop) */}
      <header className="sticky top-0 z-30 border-b border-sky-400/12 bg-[#040812]/90 backdrop-blur-md pt-safe">
        <div className="mx-auto flex h-[52px] max-w-7xl items-center justify-between gap-8 px-4 sm:h-14 sm:px-6">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('assistant')}
            className="font-display text-lg font-bold tracking-[0.18em] text-sky-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-md"
          >
            JARVIS
          </button>

          {/* Zone 2: 4 clean single-line navigation links (Desktop) */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-sky-300'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-sky-400" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            {isInstallable || isIOS ? (
              <PWAInstallButton />
            ) : (
              <button
                type="button"
                onClick={handleNewSession}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
              >
                <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                New Chat
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Transient Notice Banner */}
      {notice && (
        <div className="fixed inset-x-4 top-[62px] z-40 mx-auto max-w-lg">
          <div
            role="status"
            aria-live="polite"
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${
              notice.kind === 'error'
                ? 'border-rose-400/35 bg-[#200B14]/95 text-rose-100'
                : 'border-sky-400/30 bg-[#081A33]/95 text-sky-100'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle
                className={`h-4 w-4 shrink-0 ${
                  notice.kind === 'error' ? 'text-rose-400' : 'text-sky-400'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Responsive Workspace (Mobile single column -> Desktop 2-column command deck) */}
      <main className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 pt-4 pb-20 md:pb-8 sm:px-6 lg:grid lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-8 lg:pt-6">
        {/* Desktop Persistent Left Voice Core Dock */}
        <aside className="hidden lg:flex lg:flex-col lg:justify-between lg:rounded-3xl lg:border lg:border-sky-400/14 lg:bg-[#071022]/90 lg:p-6 lg:sticky lg:top-[80px] lg:h-[calc(100dvh-112px)]">
          <div className="flex flex-col items-center">
            <JarvisOrb
              phase={phase}
              audioLevel={activeAudioLevel}
              wakePhrase={settings.wakePhrase}
              onActivate={handleCoreActivate}
            />

            {voice.interimTranscript && (
              <p className="mt-4 w-full rounded-xl border border-sky-400/20 bg-sky-500/10 px-3.5 py-2.5 text-center text-xs text-sky-100">
                &ldquo;{voice.interimTranscript}&rdquo;
              </p>
            )}
          </div>

          <div className="space-y-4">
            {/* Language Quick Switcher */}
            <div>
              <p className="mb-2 text-xs font-medium text-slate-400">Language</p>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#040812] p-1">
                {(
                  [
                    { id: 'hinglish', label: 'Hinglish' },
                    { id: 'hindi', label: 'हिन्दी' },
                    { id: 'english', label: 'English' },
                  ] as { id: LanguageMode; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, language: opt.id }))}
                    className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      settings.language === opt.id
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Wake Word Quick Switch */}
            <div className="flex items-center justify-between rounded-xl border border-sky-400/12 bg-[#0B1528] px-3.5 py-3">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-100">
                  &ldquo;{settings.wakePhrase}&rdquo; Standby
                </p>
                <p className="text-[11px] text-slate-400">
                  {voice.isWakeStandby ? 'Listening for wake phrase' : 'Hands-free off'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.permissions.wakeWordEnabled}
                disabled={!voice.speechSupported}
                onClick={() =>
                  setSettings((s) => ({
                    ...s,
                    permissions: {
                      ...s.permissions,
                      wakeWordEnabled: !s.permissions.wakeWordEnabled,
                    },
                  }))
                }
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40 ${
                  settings.permissions.wakeWordEnabled ? 'bg-sky-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                    settings.permissions.wakeWordEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Quiet Unboxed Device Metadata Line */}
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] text-slate-400 font-mono tabular-nums">
              <span>{settings.voiceEngine === 'neural' ? `Voice: ${settings.neuralVoice}` : 'Device TTS'}</span>
              {deviceState.batteryLevel !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Battery {deviceState.batteryLevel}%</span>
                </>
              )}
              {activeTimersCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-sky-300">
                    {activeTimersCount} timer{activeTimersCount > 1 ? 's' : ''}
                  </span>
                </>
              )}
            </div>
          </div>
        </aside>

        {/* Primary Right Column (Full width on mobile, main workspace on desktop) */}
        <section className="flex min-w-0 flex-1 flex-col">
          {activeTab === 'assistant' && (
            <div className="flex flex-1 flex-col">
              {/* Mobile Compact Orb + Language / Wake Bar */}
              <div className="mb-4 flex flex-col items-center lg:hidden">
                <JarvisOrb
                  phase={phase}
                  audioLevel={activeAudioLevel}
                  wakePhrase={settings.wakePhrase}
                  compact
                  onActivate={handleCoreActivate}
                />

                {voice.interimTranscript && (
                  <p className="mt-2.5 w-full max-w-md rounded-xl border border-sky-400/20 bg-sky-500/10 px-3 py-2 text-center text-xs text-sky-100">
                    &ldquo;{voice.interimTranscript}&rdquo;
                  </p>
                )}

                <div className="mt-3 flex w-full max-w-md items-center justify-between gap-2">
                  <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl border border-sky-400/12 bg-[#0B1528] p-1">
                    {(
                      [
                        { id: 'hinglish', label: 'Hinglish' },
                        { id: 'hindi', label: 'हिन्दी' },
                        { id: 'english', label: 'English' },
                      ] as { id: LanguageMode; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, language: opt.id }))}
                        className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          settings.language === opt.id
                            ? 'bg-sky-500 text-slate-950'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={!voice.speechSupported}
                    onClick={() =>
                      setSettings((s) => ({
                        ...s,
                        permissions: {
                          ...s.permissions,
                          wakeWordEnabled: !s.permissions.wakeWordEnabled,
                        },
                      }))
                    }
                    className={`min-h-[42px] rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                      settings.permissions.wakeWordEnabled
                        ? 'border-sky-400/60 bg-sky-500/18 text-sky-200'
                        : 'border-sky-400/14 bg-[#0B1528] text-slate-300'
                    }`}
                  >
                    {settings.permissions.wakeWordEnabled ? 'Wake On' : 'Wake Off'}
                  </button>
                </div>
              </div>

              {/* Conversation Stream */}
              <div
                ref={chatScrollRef}
                className="flex-1 space-y-4 overflow-y-auto rounded-2xl border border-sky-400/12 bg-[#071022]/75 p-4 sm:p-5 min-h-[260px] max-h-[54dvh] lg:max-h-[calc(100dvh-216px)]"
              >
                {(!activeSession || activeSession.messages.length === 0) ? (
                  <div className="flex h-full flex-col justify-between py-2">
                    <div>
                      <h1 className="font-display text-xl font-semibold tracking-tight text-slate-100 sm:text-2xl text-balance">
                        Good to see you. How can I assist?
                      </h1>
                      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-slate-400">
                        Speak naturally in Hindi, Hinglish, or English — ask questions, open Android apps, control your flashlight or timers, or say &ldquo;{settings.wakePhrase}&rdquo; hands-free.
                      </p>
                    </div>

                    <div className="mt-6">
                      <p className="mb-2.5 text-xs font-medium text-slate-400">
                        Try a command
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {QUICK_PROMPTS[settings.language].map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => sendMessage(prompt)}
                            className="min-h-[48px] rounded-xl border border-sky-400/16 bg-[#0B1528] px-4 py-3 text-left text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/45 hover:bg-[#101E38]"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    {activeSession.messages.map((msg) => {
                      const isUser = msg.role === 'user';
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 ${
                              isUser
                                ? 'bg-sky-500/18 border border-sky-400/30 text-slate-100'
                                : 'bg-[#0B1528] border border-sky-400/14 text-slate-100'
                            }`}
                          >
                            <p className="whitespace-pre-wrap text-sm leading-relaxed">
                              {msg.text}
                            </p>

                            {msg.error && (
                              <p className="mt-2 text-xs text-rose-300">
                                Detail: {msg.error}
                              </p>
                            )}

                            {msg.actions &&
                              msg.actions.map((action) => (
                                <ActionCard
                                  key={action.id}
                                  action={action}
                                  onApprove={(act) =>
                                    executeJarvisAction(act, activeSession.id, msg.id)
                                  }
                                  onDismiss={(act) =>
                                    updateActionInSession(activeSession.id, msg.id, act.id, {
                                      status: 'dismissed',
                                      resultMessage: 'Cancelled by user.',
                                    })
                                  }
                                />
                              ))}
                          </div>

                          {/* Clean unboxed metadata + playback actions */}
                          <div className="mt-1.5 flex items-center gap-2.5 px-1 text-[11px] text-slate-500">
                            <span className="font-mono tabular-nums">
                              {formatMessageTime(msg.timestamp)}
                            </span>
                            {!isUser && (
                              <>
                                <span aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  onClick={() => speakResponse(msg.text, msg.language)}
                                  className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-300"
                                >
                                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Speak
                                </button>
                                <span aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyMessage(msg)}
                                  className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-300"
                                >
                                  {copiedId === msg.id ? (
                                    <>
                                      <Check className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                      Copy
                                    </>
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {isThinking && (
                      <div className="flex items-start">
                        <div className="rounded-2xl border border-sky-400/14 bg-[#0B1528] px-4 py-3 text-xs text-sky-300">
                          Thinking...
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Thumb-Zone Voice + Text Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage(inputText);
                }}
                className="mt-3 flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={handleCoreActivate}
                  aria-label={
                    isSpeaking
                      ? 'Stop speaking'
                      : voice.isListening || voice.isRecordingFallback
                      ? 'Stop listening'
                      : 'Start voice input'
                  }
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    isSpeaking
                      ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      : voice.isListening || voice.isRecordingFallback
                      ? 'bg-sky-400 text-slate-950 shadow-[0_0_24px_rgba(56,189,248,0.5)]'
                      : 'border border-sky-400/25 bg-[#0B1528] text-sky-300 hover:border-sky-400/50 hover:bg-sky-500/15'
                  }`}
                >
                  {isSpeaking ? (
                    <Square className="h-4 w-4 fill-current" />
                  ) : voice.isListening || voice.isRecordingFallback ? (
                    <MicOff className="h-5 w-5" />
                  ) : (
                    <Mic className="h-5 w-5" />
                  )}
                </button>

                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={
                    settings.language === 'hindi'
                      ? 'हिन्दी या हिंग्लिश में पूछें या कमांड दें...'
                      : settings.language === 'english'
                      ? 'Ask JARVIS or speak a command...'
                      : 'Hindi, Hinglish ya English mein poochein...'
                  }
                  className="h-12 min-w-0 flex-1 rounded-2xl border border-sky-400/18 bg-[#0B1528] px-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={!inputText.trim() || isThinking}
                  aria-label="Send message"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-500 text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          )}

          {activeTab === 'controls' && (
            <DeviceControlsView
              deviceState={deviceState}
              timers={timers}
              onToggleTorch={handleToggleTorch}
              onToggleWakeLock={handleToggleWakeLock}
              onTriggerVibrate={() => {
                const res = triggerVibration([70, 40, 100]);
                showNotice(res.ok ? 'info' : 'error', res.message);
              }}
              onFetchLocation={handleRequestLocation}
              onSetVolume={(v) => setDeviceState((p) => ({ ...p, volumeLevel: v }))}
              onSetScreenDim={(v) => setDeviceState((p) => ({ ...p, screenDimLevel: v }))}
              onLaunchApp={handleQuickLaunchApp}
              onCancelTimer={(id) => setTimers((prev) => prev.filter((t) => t.id !== id))}
              onQuickTimer={(title, seconds) => {
                setTimers((prev) => [
                  {
                    id: `tmr_${Date.now()}`,
                    title,
                    totalSeconds: seconds,
                    remainingSeconds: seconds,
                    createdAt: Date.now(),
                    completed: false,
                  },
                  ...prev,
                ]);
                showNotice('info', `Started ${title}.`);
              }}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              sessions={sessions}
              activeSessionId={activeSession?.id || ''}
              onSelectSession={(id) => {
                setActiveSessionId(id);
                setActiveTab('assistant');
              }}
              onNewSession={handleNewSession}
              onDeleteSession={handleDeleteSession}
              onClearAll={handleClearAllSessions}
              onSpeakText={(txt) => speakResponse(txt)}
            />
          )}

          {activeTab === 'setup' && (
            <SetupPermissionsView
              settings={settings}
              deviceState={deviceState}
              speechSupported={voice.speechSupported}
              onUpdateSettings={(patch) =>
                setSettings((prev) => ({ ...prev, ...patch }))
              }
              onUpdatePermissions={(patch: Partial<PermissionMatrix>) =>
                setSettings((prev) => ({
                  ...prev,
                  permissions: { ...prev.permissions, ...patch },
                }))
              }
              onRequestMicPermission={handleRequestMic}
              onRequestNotificationPermission={handleRequestNotifications}
              onRequestLocationPermission={handleRequestLocation}
              onTestVoice={() => {
                const sample =
                  settings.language === 'hindi'
                    ? 'नमस्ते, मैं जार्विस हूँ। आपकी सहायता के लिए तैयार हूँ।'
                    : settings.language === 'english'
                    ? 'Hello. JARVIS voice systems are calibrated and ready.'
                    : 'Namaste, main JARVIS hoon. Aapki help ke liye bilkul ready hoon.';
                speakResponse(sample, settings.language);
              }}
            />
          )}
        </section>
      </main>

      {/* Mobile Bottom Tab Bar (Compact 56px + safe area, keeps combined sticky height <= 15%) */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-sky-400/14 bg-[#040812]/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-14 grid-cols-4 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="text-[11px] font-medium leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
