import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side Gemini clients
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS (speechConfig / speechMetadata)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const openAndroidAppDeclaration: FunctionDeclaration = {
  name: 'open_android_app',
  description:
    'Open an installed Android app or launch a deep link on the user phone (e.g. WhatsApp, YouTube, Spotify, Instagram, Google Maps, Chrome, Camera, Phone, Messages, Gmail, Settings, Calculator, Calendar, Clock, Telegram, UPI/GPay, Contacts, Play Store).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      appName: {
        type: Type.STRING,
        description:
          'Canonical app name such as whatsapp, youtube, maps, spotify, instagram, chrome, phone, messages, gmail, camera, settings, calculator, clock, calendar, telegram, contacts, playstore, upi, x, facebook, linkedin.',
      },
      query: {
        type: Type.STRING,
        description:
          'Optional search query, destination, phone number, or message body to pass to the app (e.g. YouTube search, Maps destination, WhatsApp text).',
      },
      recipient: {
        type: Type.STRING,
        description:
          'Optional phone number or email recipient when opening Phone, SMS, WhatsApp, or Gmail.',
      },
    },
    required: ['appName'],
  },
};

const controlDeviceDeclaration: FunctionDeclaration = {
  name: 'control_device',
  description:
    'Control supported Android or mobile browser device capabilities: flashlight/torch, screen wake lock, vibration/haptics, battery check, screen brightness dimmer, assistant volume, current GPS location, share sheet, phone call, SMS, email, or opening Android system settings panels (Wi-Fi, Bluetooth, Display, Sound).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description:
          'One of: flashlight_on, flashlight_off, flashlight_toggle, vibrate, battery_status, wake_lock_on, wake_lock_off, dim_screen, brighten_screen, set_volume, get_location, share_text, make_call, send_sms, send_email, open_wifi_settings, open_bluetooth_settings, open_display_settings, open_sound_settings.',
      },
      value: {
        type: Type.STRING,
        description:
          'Optional parameter such as numeric percentage (0-100) for volume/dimming, phone number for call/sms, email address, or text to share/send.',
      },
      message: {
        type: Type.STRING,
        description: 'Optional SMS body, email body, or shared text.',
      },
    },
    required: ['action'],
  },
};

const setTimerOrReminderDeclaration: FunctionDeclaration = {
  name: 'set_timer_or_reminder',
  description:
    'Start a real countdown timer or reminder alert with sound and notification on the user device.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Short label for the timer or reminder (e.g., Chai timer, Take medicine, Call Mom).',
      },
      durationSeconds: {
        type: Type.NUMBER,
        description: 'Duration in seconds until the timer or reminder fires (minimum 5 seconds).',
      },
    },
    required: ['title', 'durationSeconds'],
  },
};

const JARVIS_TOOLS = [
  {
    functionDeclarations: [
      openAndroidAppDeclaration,
      controlDeviceDeclaration,
      setTimerOrReminderDeclaration,
    ],
  },
];

function buildSystemInstruction(
  language: string,
  deviceContext?: Record<string, unknown>
): string {
  const languageDirective =
    language === 'hindi'
      ? 'Respond primarily in natural, clear Hindi written in Devanagari script (हिन्दी). Keep technical Android/app names clear and pronounceable.'
      : language === 'english'
      ? 'Respond in crisp, articulate, polite English in the style of a refined personal AI assistant.'
      : 'Respond in natural conversational Hinglish (smooth mix of Hindi in Roman script and everyday English, just like urban Indian speakers talk — e.g. "Bilkul, main YouTube open kar raha hoon." or "Battery abhi 82% par hai."). If the user speaks pure Devanagari Hindi or pure English, adapt gracefully while keeping Hinglish natural.';

  const contextSummary = deviceContext
    ? `\nLive Device Telemetry (verified from client): ${JSON.stringify(deviceContext)}`
    : '';

  return [
    'You are JARVIS, a futuristic, calm, hyper-capable personal Android AI assistant.',
    languageDirective,
    'Core guidelines:',
    '- Keep voice responses concise, clear, and natural to hear aloud (usually 1–3 sentences unless the user asks for a detailed explanation).',
    '- Avoid markdown asterisks, code blocks, or heavy formatting in normal spoken answers so Text-to-Speech sounds smooth.',
    '- When the user asks to open an app (e.g., "WhatsApp kholo", "YouTube par Arijit Singh chalao", "Open Google Maps to Delhi Airport", "Spotify open karo"), ALWAYS call the `open_android_app` tool.',
    '- When the user asks to toggle flashlight/torch ("torch on karo", "flashlight jalao"), check battery ("battery kitni hai"), vibrate, change brightness/volume, keep screen awake, call/SMS someone, find location, or open Wi-Fi/Bluetooth/Display settings, ALWAYS call `control_device`.',
    '- When the user asks to set a timer or reminder ("5 minute ka timer lagao", "10 second mein yaad dilana"), ALWAYS call `set_timer_or_reminder`.',
    '- Never claim you directly toggled hardware settings that Android web apps cannot toggle silently (like Wi-Fi or Bluetooth radio); instead invoke the settings intent tool and explain politely that you are opening Android settings or requesting permission.',
    '- Be warm, sharp, respectful, and reliable.',
    contextSummary,
  ].join('\n');
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 0;
      const isTransient = status === 429 || status === 503 || status === 500;
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 450 * attempt));
    }
  }
  throw lastError;
}

function formatGeminiError(err: unknown): { status: number; message: string; code: string } {
  const raw =
    err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unexpected Gemini API error';
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: number }).status) || 500
      : 500;

  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      code: 'API_KEY_MISSING',
      message:
        'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (status === 401 || status === 403 || raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message:
        'Gemini API access was denied. Please check your API key in Settings > Secrets.',
    };
  }
  if (status === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message:
        'JARVIS is temporarily rate-limited. Please wait a moment and try again.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    code: 'GEMINI_ERROR',
    message: raw.slice(0, 260),
  };
}

function describeActionLabel(name: string, args: Record<string, unknown>): string {
  if (name === 'open_android_app') {
    const app = String(args.appName || 'App');
    const prettyApp = app.charAt(0).toUpperCase() + app.slice(1);
    return args.query ? `Open ${prettyApp} (${String(args.query)})` : `Open ${prettyApp}`;
  }
  if (name === 'set_timer_or_reminder') {
    const title = String(args.title || 'Timer');
    const sec = Number(args.durationSeconds || 60);
    return `Set timer: ${title} (${sec}s)`;
  }
  if (name === 'control_device') {
    const map: Record<string, string> = {
      flashlight_on: 'Turn Flashlight On',
      flashlight_off: 'Turn Flashlight Off',
      flashlight_toggle: 'Toggle Flashlight',
      vibrate: 'Trigger Haptic Pulse',
      battery_status: 'Check Battery Status',
      wake_lock_on: 'Enable Screen Wake Lock',
      wake_lock_off: 'Disable Screen Wake Lock',
      dim_screen: 'Dim Display Overlay',
      brighten_screen: 'Brighten Display Overlay',
      set_volume: 'Adjust Assistant Volume',
      get_location: 'Read GPS Location',
      share_text: 'Open Android Share Sheet',
      make_call: 'Start Phone Call',
      send_sms: 'Compose SMS Message',
      send_email: 'Compose Email',
      open_wifi_settings: 'Open Android Wi-Fi Settings',
      open_bluetooth_settings: 'Open Android Bluetooth Settings',
      open_display_settings: 'Open Android Display Settings',
      open_sound_settings: 'Open Android Sound Settings',
    };
    const act = String(args.action || 'device');
    return map[act] || `Device Control: ${act}`;
  }
  return name;
}

const VALID_VOICES = new Set(['Charon', 'Fenrir', 'Kore', 'Puck', 'Zephyr']);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'jarvis-assistant',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
      timestamp: Date.now(),
    });
  });

  // Main AI conversation + Android command routing endpoint
  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const { message, history, language = 'hinglish', deviceContext } = req.body ?? {};
      if (typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }

      const trimmedMessage = message.trim().slice(0, 4000);
      const safeHistory: Content[] = Array.isArray(history)
        ? history
            .slice(-14)
            .filter(
              (item): item is { role: 'user' | 'assistant'; text: string } =>
                item &&
                (item.role === 'user' || item.role === 'assistant') &&
                typeof item.text === 'string' &&
                item.text.trim().length > 0
            )
            .map((item) => ({
              role: item.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: item.text.slice(0, 2000) }],
            }))
        : [];

      const contents: Content[] = [
        ...safeHistory,
        { role: 'user', parts: [{ text: trimmedMessage }] },
      ];

      const systemInstruction = buildSystemInstruction(
        String(language),
        typeof deviceContext === 'object' && deviceContext !== null
          ? (deviceContext as Record<string, unknown>)
          : undefined
      );

      const firstResponse = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction,
            tools: JARVIS_TOOLS,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        })
      );

      const functionCalls = firstResponse.functionCalls ?? [];
      let replyText = (firstResponse.text ?? '').trim();

      const extractedActions = functionCalls.map((fc, index) => {
        const args =
          fc.args && typeof fc.args === 'object' ? (fc.args as Record<string, unknown>) : {};
        return {
          id: fc.id || `act_${Date.now()}_${index}`,
          type: fc.name,
          label: describeActionLabel(fc.name || 'control_device', args),
          args,
        };
      });

      // If Gemini issued function calls without accompanying speech text, run a quick confirmation turn
      if (functionCalls.length > 0 && !replyText) {
        const previousContent = firstResponse.candidates?.[0]?.content;
        if (previousContent) {
          const functionResponseParts = functionCalls.map((fc) => ({
            functionResponse: {
              id: fc.id,
              name: fc.name,
              response: {
                status: 'queued_for_android_execution',
                action: fc.name,
                args: fc.args ?? {},
                guidance:
                  'Acknowledge this action naturally in 1 short spoken sentence in the active language.',
              },
            },
          }));

          const followUp = await withRetry(() =>
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: [
                ...contents,
                previousContent,
                { role: 'user', parts: functionResponseParts },
              ],
              config: {
                systemInstruction,
                tools: JARVIS_TOOLS,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              },
            })
          );
          replyText = (followUp.text ?? '').trim();
        }
      }

      if (!replyText && extractedActions.length > 0) {
        replyText =
          language === 'hindi'
            ? `जी, ${extractedActions[0].label} कमांड तैयार है।`
            : language === 'english'
            ? `Understood. Executing ${extractedActions[0].label}.`
            : `Bilkul, ${extractedActions[0].label} execute kar raha hoon.`;
      }

      res.json({
        reply: replyText,
        actions: extractedActions,
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // High-fidelity Neural TTS endpoint using Gemini 3.8 Flash Lite TTS (v1beta)
  app.post('/api/tts', async (req: Request, res: Response) => {
    try {
      const { text, voiceName = 'Charon', language = 'hinglish' } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }

      const cleanText = text
        .replace(/[*_`#]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1200);

      const safeVoice = VALID_VOICES.has(String(voiceName)) ? String(voiceName) : 'Charon';
      const styleHint =
        language === 'hindi'
          ? 'Calm, warm, futuristic personal AI assistant speaking clear natural Hindi'
          : language === 'english'
          ? 'Calm, articulate, intelligent personal AI assistant with crisp diction'
          : 'Calm, friendly, intelligent Indian personal AI assistant speaking natural Hinglish';

      const response = await withRetry(() =>
        ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanText,
                  speechMetadata: {
                    style: styleHint,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: safeVoice },
              },
            },
          },
        })
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'TTS model returned no audio data.' });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // Fallback / push-to-record speech transcription using Gemini 3.5 Transcribe
  app.post('/api/transcribe', async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType = 'audio/webm', language = 'hinglish' } = req.body ?? {};
      if (typeof audioBase64 !== 'string' || audioBase64.length < 20) {
        res.status(400).json({ error: 'Valid base64 audio payload is required.' });
        return;
      }

      const prompt =
        language === 'hindi'
          ? 'Transcribe this speech accurately in Hindi (Devanagari). Output only the spoken transcript without extra commentary.'
          : language === 'english'
          ? 'Transcribe this speech accurately in English. Output only the spoken transcript without extra commentary.'
          : 'Transcribe this speech accurately in natural Hinglish (Romanized Hindi + English as spoken). Output only the spoken transcript without extra commentary.';

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: String(mimeType).split(';')[0] || 'audio/webm',
                  data: audioBase64,
                },
              },
              { text: prompt },
            ],
          },
        })
      );

      const transcript = (response.text ?? '').trim();
      res.json({ transcript });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`JARVIS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start JARVIS server:', err);
  process.exit(1);
});
