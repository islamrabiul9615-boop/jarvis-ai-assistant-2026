import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageMode } from '../types/jarvis';
import { playWakeChime } from '../services/deviceBridge';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function getLocaleForLanguage(lang: LanguageMode): string {
  if (lang === 'hindi') return 'hi-IN';
  if (lang === 'english') return 'en-US';
  return 'en-IN'; // Best locale on Android Chrome for Hinglish & Indian English
}

function extractAfterWakePhrase(transcript: string, wakePhrase: string): {
  matched: boolean;
  command: string;
} {
  const lower = transcript.toLowerCase().trim();
  const normalizedWake = wakePhrase.toLowerCase().trim() || 'hey jarvis';

  const candidates = Array.from(
    new Set([
      normalizedWake,
      'hey jarvis',
      'ok jarvis',
      'hi jarvis',
      'hello jarvis',
      'jarvis',
      'hey jarvish',
      'हे जार्विस',
      'जार्विस',
    ])
  ).sort((a, b) => b.length - a.length);

  for (const phrase of candidates) {
    const idx = lower.indexOf(phrase);
    if (idx !== -1) {
      const rest = transcript
        .slice(idx + phrase.length)
        .replace(/^[,.:;!?-\s]+/, '')
        .trim();
      return { matched: true, command: rest };
    }
  }
  return { matched: false, command: '' };
}

export interface UseVoiceEngineOptions {
  language: LanguageMode;
  wakePhrase: string;
  wakeWordEnabled: boolean;
  isBusy: boolean; // thinking or speaking
  onFinalTranscript: (transcript: string, triggeredByWake: boolean) => void;
  onWakeDetected?: () => void;
  onError: (message: string) => void;
}

export function useVoiceEngine({
  language,
  wakePhrase,
  wakeWordEnabled,
  isBusy,
  onFinalTranscript,
  onWakeDetected,
  onError,
}: UseVoiceEngineOptions) {
  const [speechSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [isListening, setIsListening] = useState(false);
  const [isWakeStandby, setIsWakeStandby] = useState(false);
  const [isRecordingFallback, setIsRecordingFallback] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const modeRef = useRef<'off' | 'command' | 'wake'>('off');
  const restartTimerRef = useRef<number | null>(null);
  const commandTimeoutRef = useRef<number | null>(null);

  // Audio meter refs
  const meterStreamRef = useRef<MediaStream | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number | null>(null);

  // Fallback MediaRecorder refs
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Latest callbacks in refs to avoid stale closures
  const latestRef = useRef({
    language,
    wakePhrase,
    wakeWordEnabled,
    isBusy,
    onFinalTranscript,
    onWakeDetected,
    onError,
  });
  latestRef.current = {
    language,
    wakePhrase,
    wakeWordEnabled,
    isBusy,
    onFinalTranscript,
    onWakeDetected,
    onError,
  };

  const stopAudioMeter = useCallback(() => {
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (meterStreamRef.current) {
      meterStreamRef.current.getTracks().forEach((t) => t.stop());
      meterStreamRef.current = null;
    }
    if (meterCtxRef.current) {
      meterCtxRef.current.close().catch(() => {});
      meterCtxRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startAudioMeter = useCallback(async () => {
    stopAudioMeter();
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      meterStreamRef.current = stream;
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      meterCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      const bins = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(bins);
        let sum = 0;
        for (let i = 0; i < bins.length; i++) sum += bins[i];
        const avg = sum / bins.length / 255;
        setAudioLevel(Math.min(1, avg * 2.4));
        meterRafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // If meter stream conflicts on low-end Android devices, fail quietly without blocking SpeechRecognition
    }
  }, [stopAudioMeter]);

  const stopRecognition = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (commandTimeoutRef.current !== null) {
      window.clearTimeout(commandTimeoutRef.current);
      commandTimeoutRef.current = null;
    }
    modeRef.current = 'off';
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setIsWakeStandby(false);
    setInterimTranscript('');
    stopAudioMeter();
  }, [stopAudioMeter]);

  const startSpeechSession = useCallback(
    (sessionMode: 'command' | 'wake') => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) return false;

      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
      if (commandTimeoutRef.current !== null) {
        window.clearTimeout(commandTimeoutRef.current);
        commandTimeoutRef.current = null;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }

      const recognition = new Ctor();
      recognition.lang = getLocaleForLanguage(latestRef.current.language);
      recognition.interimResults = true;
      recognition.continuous = sessionMode === 'wake';
      recognition.maxAlternatives = 1;

      modeRef.current = sessionMode;
      recognitionRef.current = recognition;

      recognition.onstart = () => {
        if (sessionMode === 'command') {
          setIsListening(true);
          setIsWakeStandby(false);
          startAudioMeter();
        } else {
          setIsWakeStandby(true);
          setIsListening(false);
        }
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalText = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript || '';
          if (result.isFinal) {
            finalText += text + ' ';
          } else {
            interim += text;
          }
        }

        const combined = (finalText || interim).trim();

        if (modeRef.current === 'wake') {
          if (!combined) return;
          const wakeCheck = extractAfterWakePhrase(combined, latestRef.current.wakePhrase);
          if (wakeCheck.matched) {
            playWakeChime();
            latestRef.current.onWakeDetected?.();

            if (wakeCheck.command && finalText.trim().length > 0) {
              // Full command spoken right after "Hey Jarvis" in one breath
              stopRecognition();
              latestRef.current.onFinalTranscript(wakeCheck.command, true);
              return;
            }

            if (finalText.trim().length > 0 || wakeCheck.command.length === 0) {
              // Transition smoothly into active command capture mode
              setInterimTranscript('Listening for command...');
              startSpeechSession('command');
            }
          }
          return;
        }

        // Active command mode
        setInterimTranscript(combined);
        if (finalText.trim()) {
          const cleanFinal = finalText.trim();
          stopRecognition();
          latestRef.current.onFinalTranscript(cleanFinal, false);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        const err = event.error;
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          stopRecognition();
          latestRef.current.onError(
            'Microphone access blocked. Allow microphone permission in browser settings to use voice commands.'
          );
          return;
        }
        if (err === 'no-speech' || err === 'aborted') {
          return;
        }
        if (modeRef.current === 'command') {
          latestRef.current.onError(`Speech recognition error: ${err}`);
          stopRecognition();
        }
      };

      recognition.onend = () => {
        const prevMode = modeRef.current;
        if (prevMode === 'command') {
          setIsListening(false);
          setInterimTranscript('');
          stopAudioMeter();
          modeRef.current = 'off';
          // Resume wake-word standby if enabled and not busy
          if (latestRef.current.wakeWordEnabled && !latestRef.current.isBusy) {
            restartTimerRef.current = window.setTimeout(() => {
              if (latestRef.current.wakeWordEnabled && !latestRef.current.isBusy && modeRef.current === 'off') {
                startSpeechSession('wake');
              }
            }, 600);
          }
        } else if (prevMode === 'wake') {
          setIsWakeStandby(false);
          modeRef.current = 'off';
          if (latestRef.current.wakeWordEnabled && !latestRef.current.isBusy) {
            restartTimerRef.current = window.setTimeout(() => {
              if (latestRef.current.wakeWordEnabled && !latestRef.current.isBusy && modeRef.current === 'off') {
                startSpeechSession('wake');
              }
            }, 850);
          }
        }
      };

      try {
        recognition.start();
        if (sessionMode === 'command') {
          commandTimeoutRef.current = window.setTimeout(() => {
            if (modeRef.current === 'command') {
              stopRecognition();
            }
          }, 12000);
        }
        return true;
      } catch {
        return false;
      }
    },
    [startAudioMeter, stopAudioMeter, stopRecognition]
  );

  // Manage wake-word standby automatically when toggle or busy state changes
  useEffect(() => {
    if (!speechSupported) return;
    if (wakeWordEnabled && !isBusy && modeRef.current === 'off') {
      const timer = window.setTimeout(() => {
        if (latestRef.current.wakeWordEnabled && !latestRef.current.isBusy && modeRef.current === 'off') {
          startSpeechSession('wake');
        }
      }, 450);
      return () => window.clearTimeout(timer);
    }
    if ((!wakeWordEnabled || isBusy) && modeRef.current === 'wake') {
      stopRecognition();
    }
  }, [wakeWordEnabled, isBusy, speechSupported, startSpeechSession, stopRecognition]);

  useEffect(() => {
    return () => {
      stopRecognition();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, [stopRecognition]);

  // Fallback audio recording -> /api/transcribe when SpeechRecognition is unavailable
  const startFallbackRecording = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      latestRef.current.onError('Audio recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';

      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setIsRecordingFallback(false);
        stopAudioMeter();

        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        if (blob.size < 400) return;

        setInterimTranscript('Transcribing voice...');
        try {
          const reader = new FileReader();
          const base64: string = await new Promise((resolve, reject) => {
            reader.onloadend = () => {
              const result = String(reader.result || '');
              resolve(result.split(',')[1] || '');
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });

          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType,
              language: latestRef.current.language,
            }),
          });
          const data = (await res.json()) as { transcript?: string; error?: string };
          setInterimTranscript('');
          if (!res.ok) {
            latestRef.current.onError(data.error || 'Voice transcription failed.');
            return;
          }
          if (data.transcript) {
            latestRef.current.onFinalTranscript(data.transcript, false);
          }
        } catch {
          setInterimTranscript('');
          latestRef.current.onError('Could not reach transcription service.');
        }
      };

      recorder.start();
      setIsRecordingFallback(true);
      setInterimTranscript('Recording... tap again to send');
      startAudioMeter();
    } catch {
      latestRef.current.onError('Microphone permission denied.');
    }
  }, [startAudioMeter, stopAudioMeter]);

  const toggleListening = useCallback(() => {
    if (isRecordingFallback) {
      recorderRef.current?.stop();
      return;
    }
    if (isListening) {
      stopRecognition();
      return;
    }

    if (speechSupported) {
      playWakeChime();
      startSpeechSession('command');
    } else {
      playWakeChime();
      startFallbackRecording();
    }
  }, [
    isListening,
    isRecordingFallback,
    speechSupported,
    startSpeechSession,
    startFallbackRecording,
    stopRecognition,
  ]);

  return {
    speechSupported,
    isListening,
    isWakeStandby,
    isRecordingFallback,
    interimTranscript,
    audioLevel,
    toggleListening,
    stopListening: stopRecognition,
  };
}
