import type { LanguageMode, NeuralVoiceName, VoiceEngine } from '../types/jarvis';

export interface SpeakOptions {
  text: string;
  language: LanguageMode;
  engine: VoiceEngine;
  neuralVoice: NeuralVoiceName;
  volume: number; // 0 to 100
  rate: number; // 0.75 to 1.4
  onStart?: () => void;
  onLevel?: (level: number) => void;
  onEnd?: () => void;
  onError?: (msg: string) => void;
}

class JarvisTTSManager {
  private currentAudio: HTMLAudioElement | null = null;
  private rafId: number | null = null;
  private analyser: AnalyserNode | null = null;
  private audioCtx: AudioContext | null = null;
  private abortController: AbortController | null = null;

  stop(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.src = '';
      } catch {
        // ignore
      }
      this.currentAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  async speak(options: SpeakOptions): Promise<void> {
    this.stop();
    const cleanText = options.text.replace(/[*_`#]/g, '').trim();
    if (!cleanText) {
      options.onEnd?.();
      return;
    }

    if (options.engine === 'neural' && navigator.onLine) {
      try {
        await this.speakNeural(cleanText, options);
        return;
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          options.onEnd?.();
          return;
        }
        // Gracefully fall back to browser speech synthesis so voice output never dies silently
        options.onError?.('Neural TTS unavailable — switched to device voice.');
      }
    }

    this.speakBrowser(cleanText, options);
  }

  private async speakNeural(text: string, options: SpeakOptions): Promise<void> {
    const controller = new AbortController();
    this.abortController = controller;

    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        text,
        voiceName: options.neuralVoice,
        language: options.language,
      }),
    });

    if (!res.ok) {
      throw new Error(`TTS HTTP ${res.status}`);
    }

    const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
    if (!data.audioBase64) {
      throw new Error('Missing audio payload');
    }

    const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
    audio.volume = Math.max(0, Math.min(1, options.volume / 100));
    audio.playbackRate = Math.max(0.75, Math.min(1.4, options.rate));
    this.currentAudio = audio;

    // Connect Web Audio AnalyserNode for reactive Arc Core waveform
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        if (!this.audioCtx) {
          this.audioCtx = new Ctx();
        }
        if (this.audioCtx.state === 'suspended') {
          await this.audioCtx.resume();
        }
        const source = this.audioCtx.createMediaElementSource(audio);
        const analyser = this.audioCtx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        analyser.connect(this.audioCtx.destination);
        this.analyser = analyser;
      }
    } catch {
      this.analyser = null;
    }

    return new Promise<void>((resolve, reject) => {
      const pumpLevel = () => {
        if (!this.currentAudio || this.currentAudio.paused) return;
        if (this.analyser) {
          const bins = new Uint8Array(this.analyser.frequencyBinCount);
          this.analyser.getByteFrequencyData(bins);
          let sum = 0;
          for (let i = 0; i < bins.length; i++) sum += bins[i];
          const avg = sum / bins.length / 255;
          options.onLevel?.(Math.min(1, avg * 2.1));
        } else {
          options.onLevel?.(0.35 + Math.random() * 0.3);
        }
        this.rafId = requestAnimationFrame(pumpLevel);
      };

      audio.onplay = () => {
        options.onStart?.();
        pumpLevel();
      };

      audio.onended = () => {
        if (this.rafId !== null) cancelAnimationFrame(this.rafId);
        this.rafId = null;
        this.currentAudio = null;
        options.onLevel?.(0);
        options.onEnd?.();
        resolve();
      };

      audio.onerror = () => {
        if (this.rafId !== null) cancelAnimationFrame(this.rafId);
        this.rafId = null;
        this.currentAudio = null;
        options.onLevel?.(0);
        reject(new Error('Audio playback failed'));
      };

      audio.play().catch((playErr) => {
        this.currentAudio = null;
        reject(playErr);
      });
    });
  }

  private speakBrowser(text: string, options: SpeakOptions): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      options.onError?.('Speech synthesis is not supported in this browser.');
      options.onEnd?.();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    const hasDevanagari = /[\u0900-\u097F]/.test(text);
    const targetLang =
      options.language === 'hindi' || hasDevanagari
        ? 'hi-IN'
        : options.language === 'hinglish'
        ? 'en-IN'
        : 'en-GB';

    utterance.lang = targetLang;
    utterance.volume = Math.max(0, Math.min(1, options.volume / 100));
    utterance.rate = Math.max(0.75, Math.min(1.4, options.rate));

    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.split('-')[0])) ||
      voices[0];
    if (preferred) {
      utterance.voice = preferred;
    }

    let speakingPulse = true;
    const animatePulse = () => {
      if (!speakingPulse) return;
      options.onLevel?.(0.28 + Math.abs(Math.sin(performance.now() * 0.012)) * 0.48);
      this.rafId = requestAnimationFrame(animatePulse);
    };

    utterance.onstart = () => {
      options.onStart?.();
      animatePulse();
    };
    utterance.onend = () => {
      speakingPulse = false;
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      this.rafId = null;
      options.onLevel?.(0);
      options.onEnd?.();
    };
    utterance.onerror = () => {
      speakingPulse = false;
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      this.rafId = null;
      options.onLevel?.(0);
      options.onEnd?.();
    };

    window.speechSynthesis.speak(utterance);
  }
}

export const jarvisTTS = new JarvisTTSManager();
