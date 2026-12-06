import React from 'react';
import {
  Bell,
  CheckCircle2,
  MapPin,
  Mic,
  ShieldCheck,
  Smartphone,
  Volume2,
} from 'lucide-react';
import type {
  AssistantSettings,
  DeviceLiveState,
  LanguageMode,
  NeuralVoiceName,
  PermissionMatrix,
} from '../types/jarvis';

interface SetupPermissionsViewProps {
  settings: AssistantSettings;
  deviceState: DeviceLiveState;
  speechSupported: boolean;
  onUpdateSettings: (patch: Partial<AssistantSettings>) => void;
  onUpdatePermissions: (patch: Partial<PermissionMatrix>) => void;
  onRequestMicPermission: () => void;
  onRequestNotificationPermission: () => void;
  onRequestLocationPermission: () => void;
  onTestVoice: () => void;
}

const NEURAL_VOICES: { id: NeuralVoiceName; label: string; tone: string }[] = [
  { id: 'Charon', label: 'Charon', tone: 'Deep & calm' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Crisp & resonant' },
  { id: 'Puck', label: 'Puck', tone: 'Bright & conversational' },
  { id: 'Kore', label: 'Kore', tone: 'Clear & poised' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Warm & gentle' },
];

export const SetupPermissionsView: React.FC<SetupPermissionsViewProps> = ({
  settings,
  deviceState,
  speechSupported,
  onUpdateSettings,
  onUpdatePermissions,
  onRequestMicPermission,
  onRequestNotificationPermission,
  onRequestLocationPermission,
  onTestVoice,
}) => {
  return (
    <div className="space-y-8 pb-6">
      {/* Voice, Language & Wake Phrase */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Voice, Language & Wake Phrase
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Configure Hindi, Hinglish, and English voice recognition, custom wake phrase, and TTS output.
          </p>
        </div>

        {/* Language Mode Segmented Control */}
        <div className="rounded-2xl border border-sky-400/14 bg-[#0B1528] p-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Active Conversation Language
            </label>
            <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl bg-[#040812] p-1">
              {(
                [
                  { id: 'hinglish', label: 'Hinglish' },
                  { id: 'hindi', label: 'हिन्दी (Hindi)' },
                  { id: 'english', label: 'English' },
                ] as { id: LanguageMode; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onUpdateSettings({ language: item.id })}
                  className={`min-h-[40px] rounded-lg px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    settings.language === item.id
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Wake Phrase */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="wake-phrase-input"
                className="block text-xs font-medium text-slate-300"
              >
                Custom Wake Phrase
              </label>
              <input
                id="wake-phrase-input"
                type="text"
                value={settings.wakePhrase}
                onChange={(e) => onUpdateSettings({ wakePhrase: e.target.value })}
                placeholder="Hey Jarvis"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-sky-400/18 bg-[#040812] px-3.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Also responds to &ldquo;Hey Jarvis&rdquo; and &ldquo;हे जार्विस&rdquo;.
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-sky-400/12 bg-[#060F20] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-100">
                    Continuous Wake Standby
                  </p>
                  <p className="text-xs text-slate-400">
                    {speechSupported
                      ? 'Listens hands-free while JARVIS is open'
                      : 'Requires Chromium / Android Chrome Speech API'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.permissions.wakeWordEnabled}
                  disabled={!speechSupported}
                  onClick={() =>
                    onUpdatePermissions({
                      wakeWordEnabled: !settings.permissions.wakeWordEnabled,
                    })
                  }
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40 ${
                    settings.permissions.wakeWordEnabled ? 'bg-sky-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`block h-5 w-5 rounded-full bg-white transition-transform ${
                      settings.permissions.wakeWordEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* TTS Engine & Voice Persona */}
          <div className="border-t border-sky-400/10 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">
                Text-to-Speech Engine
              </span>
              <button
                type="button"
                onClick={onTestVoice}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/12 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/20"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Test Voice
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#040812] p-1">
              <button
                type="button"
                onClick={() => onUpdateSettings({ voiceEngine: 'neural' })}
                className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  settings.voiceEngine === 'neural'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Neural Voice (Gemini TTS)
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ voiceEngine: 'browser' })}
                className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  settings.voiceEngine === 'browser'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Instant Device Voice
              </button>
            </div>

            {settings.voiceEngine === 'neural' && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {NEURAL_VOICES.map((voice) => (
                  <button
                    key={voice.id}
                    type="button"
                    onClick={() => onUpdateSettings({ neuralVoice: voice.id })}
                    className={`min-h-[52px] rounded-xl border px-3 py-2 text-left transition-colors ${
                      settings.neuralVoice === voice.id
                        ? 'border-sky-400 bg-sky-500/16 text-sky-100'
                        : 'border-sky-400/12 bg-[#060F20] text-slate-300 hover:border-sky-400/30'
                    }`}
                  >
                    <p className="text-xs font-semibold">{voice.label}</p>
                    <p className="text-[11px] text-slate-400">{voice.tone}</p>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={settings.autoSpeak}
                  onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
                  className="h-4 w-4 rounded accent-sky-500"
                />
                Automatically speak JARVIS responses
              </label>

              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-400">Speed</span>
                <input
                  type="range"
                  min={0.8}
                  max={1.3}
                  step={0.05}
                  value={settings.speechRate}
                  onChange={(e) => onUpdateSettings({ speechRate: Number(e.target.value) })}
                  aria-label="Speech Speed"
                  className="w-24 accent-sky-400"
                />
                <span className="w-9 font-mono text-xs tabular-nums text-sky-300">
                  {settings.speechRate.toFixed(2)}x
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Permission-Based Automation */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Permission-Based Automation
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Control which Android permissions are granted and which voice commands execute automatically versus asking first.
          </p>
        </div>

        {/* System Permissions */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="flex flex-col justify-between rounded-2xl border border-sky-400/14 bg-[#0B1528] p-4">
            <div className="flex items-start justify-between gap-2">
              <Mic className="h-5 w-5 text-sky-400" aria-hidden="true" />
              <span className="text-xs font-medium capitalize text-slate-300">
                {deviceState.micPermission}
              </span>
            </div>
            <div className="mt-3">
              <p className="text-sm font-semibold text-slate-100">Microphone</p>
              <p className="mt-0.5 text-xs text-slate-400">
                Required for speech recognition and &ldquo;Hey Jarvis&rdquo;.
              </p>
              <button
                type="button"
                onClick={onRequestMicPermission}
                className="mt-3 min-h-[38px] w-full rounded-xl border border-sky-400/25 bg-sky-500/12 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/22"
              >
                {deviceState.micPermission === 'granted' ? 'Re-verify Mic' : 'Grant Microphone'}
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-sky-400/14 bg-[#0B1528] p-4">
            <div className="flex items-start justify-between gap-2">
              <Bell className="h-5 w-5 text-sky-400" aria-hidden="true" />
              <span className="text-xs font-medium capitalize text-slate-300">
                {deviceState.notificationPermission}
              </span>
            </div>
            <div className="mt-3">
              <p className="text-sm font-semibold text-slate-100">Notifications</p>
              <p className="mt-0.5 text-xs text-slate-400">
                Alerts you when timers and reminders complete.
              </p>
              <button
                type="button"
                onClick={onRequestNotificationPermission}
                className="mt-3 min-h-[38px] w-full rounded-xl border border-sky-400/25 bg-sky-500/12 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/22"
              >
                {deviceState.notificationPermission === 'granted'
                  ? 'Enabled'
                  : 'Enable Notifications'}
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-sky-400/14 bg-[#0B1528] p-4">
            <div className="flex items-start justify-between gap-2">
              <MapPin className="h-5 w-5 text-sky-400" aria-hidden="true" />
              <span className="text-xs font-medium capitalize text-slate-300">
                {deviceState.locationPermission}
              </span>
            </div>
            <div className="mt-3">
              <p className="text-sm font-semibold text-slate-100">GPS Location</p>
              <p className="mt-0.5 text-xs text-slate-400">
                Used for navigation and local Maps commands.
              </p>
              <button
                type="button"
                onClick={onRequestLocationPermission}
                className="mt-3 min-h-[38px] w-full rounded-xl border border-sky-400/25 bg-sky-500/12 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/22"
              >
                {deviceState.locationPermission === 'granted' ? 'Refresh GPS' : 'Grant Location'}
              </button>
            </div>
          </div>
        </div>

        {/* Automation Rules */}
        <div className="divide-y divide-sky-400/10 rounded-2xl border border-sky-400/14 bg-[#0B1528]">
          {[
            {
              key: 'autoOpenApps' as const,
              title: 'Auto-launch approved Android apps',
              desc: 'When disabled, JARVIS shows an Allow & Run confirmation card before opening apps.',
            },
            {
              key: 'autoControlHardware' as const,
              title: 'Auto-execute flashlight, haptics, and wake lock',
              desc: 'Allows direct voice control of supported device hardware without a tap confirmation.',
            },
            {
              key: 'autoTimers' as const,
              title: 'Auto-start timers and reminders',
              desc: 'Starts countdowns immediately when requested by voice.',
            },
            {
              key: 'autoCallsAndSms' as const,
              title: 'Auto-open Phone dialer & SMS intents',
              desc: 'Recommended off so outgoing calls and SMS always ask your explicit approval first.',
            },
            {
              key: 'keepScreenAwake' as const,
              title: 'Keep screen awake while JARVIS is active',
              desc: 'Acquires Android Screen Wake Lock to prevent sleep during hands-free sessions.',
            },
          ].map((rule) => (
            <div
              key={rule.key}
              className="flex items-center justify-between gap-4 px-4 py-3.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100">{rule.title}</p>
                <p className="mt-0.5 text-xs text-slate-400">{rule.desc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.permissions[rule.key]}
                onClick={() =>
                  onUpdatePermissions({
                    [rule.key]: !settings.permissions[rule.key],
                  })
                }
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  settings.permissions[rule.key] ? 'bg-sky-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white transition-transform ${
                    settings.permissions[rule.key] ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Android Installation & Background Setup Instructions */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Smartphone className="h-5 w-5 text-sky-400" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Android Setup & Background Guide
          </h2>
        </div>

        <div className="space-y-4 rounded-2xl border border-sky-400/14 bg-[#0B1528] p-5 text-sm leading-relaxed text-slate-300">
          <div>
            <h3 className="font-display text-sm font-semibold text-sky-200">
              01. Install JARVIS as a Standalone Android App (PWA)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Open this URL in <strong>Google Chrome on Android</strong>, then tap the{' '}
              <strong>Install App</strong> button in the header (or Chrome menu &rarr;{' '}
              <em>Add to Home screen</em> &rarr; <em>Install</em>). JARVIS launches full-screen
              without browser chrome and caches its interface for instant startup.
            </p>
          </div>

          <div className="border-t border-sky-400/10 pt-4">
            <h3 className="font-display text-sm font-semibold text-sky-200">
              02. Enable Continuous &ldquo;Hey Jarvis&rdquo; &amp; Background Operation
            </h3>
            <ul className="mt-1.5 space-y-1.5 text-xs text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
                <span>
                  Grant <strong>Microphone</strong> and <strong>Notifications</strong> permissions above, then switch on <strong>Continuous Wake Standby</strong> and <strong>Keep screen awake</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
                <span>
                  On Android, go to <strong>Settings &rarr; Apps &rarr; Chrome (or JARVIS) &rarr; App battery usage</strong> and select <strong>Unrestricted</strong> so Android does not suspend active timers or standby sessions prematurely.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
                <span>
                  <strong>Android Platform Boundary:</strong> Modern Android restricts browser PWAs from keeping the microphone open while the phone screen is fully locked. When JARVIS is open (or split-screen / Wake Lock active), &ldquo;Hey Jarvis&rdquo; operates hands-free.
                </span>
              </li>
            </ul>
          </div>

          <div className="border-t border-sky-400/10 pt-4">
            <h3 className="font-display text-sm font-semibold text-sky-200">
              03. Optional Native Android APK Packaging (Screen-Off Wake Word)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              To run JARVIS as a native Android foreground service with lock-screen wake word and
              direct system toggles (Wi-Fi/Bluetooth), wrap this production build with Capacitor:
            </p>
            <pre className="mt-2.5 overflow-x-auto rounded-xl border border-sky-400/14 bg-[#040812] p-3 font-mono text-[11px] leading-relaxed text-sky-200">
{`npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init JARVIS com.personal.jarvis --web-dir=dist
npx cap add android && npx cap sync android
npx cap open android`}
            </pre>
            <p className="mt-2 text-[11px] text-slate-400">
              In Android Studio, declare <code>RECORD_AUDIO</code>, <code>FOREGROUND_SERVICE_MICROPHONE</code>, and <code>POST_NOTIFICATIONS</code> in <code>AndroidManifest.xml</code>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
