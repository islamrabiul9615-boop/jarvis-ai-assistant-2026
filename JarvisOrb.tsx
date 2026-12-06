import React, { useEffect, useRef } from 'react';
import type { AssistantPhase } from '../types/jarvis';

interface JarvisOrbProps {
  phase: AssistantPhase;
  audioLevel: number;
  wakePhrase: string;
  compact?: boolean;
  onActivate: () => void;
}

const PHASE_COPY: Record<AssistantPhase, { label: string; hint: string }> = {
  idle: { label: 'Ready', hint: 'Tap core to speak' },
  wake_standby: { label: 'Wake Standby', hint: 'Listening for wake phrase' },
  listening: { label: 'Listening', hint: 'Speak in Hindi, Hinglish, or English' },
  recording: { label: 'Recording', hint: 'Tap again to send voice' },
  thinking: { label: 'Processing', hint: 'Thinking through your request' },
  speaking: { label: 'Speaking', hint: 'Tap core to interrupt' },
};

export const JarvisOrb: React.FC<JarvisOrbProps> = ({
  phase,
  audioLevel,
  wakePhrase,
  compact = false,
  onActivate,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(audioLevel);
  const phaseRef = useRef(phase);

  levelRef.current = audioLevel;
  phaseRef.current = phase;

  const size = compact ? 168 : 228;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let smoothedLevel = 0;

    const draw = (timeMs: number) => {
      const t = prefersReducedMotion ? 0 : timeMs * 0.001;
      const activePhase = phaseRef.current;
      const targetLevel = levelRef.current;
      smoothedLevel += (targetLevel - smoothedLevel) * 0.22;

      const cx = size / 2;
      const cy = size / 2;
      const baseR = size * 0.31;

      ctx.clearRect(0, 0, size, size);

      // Ambient radial blue halo
      const haloBoost =
        activePhase === 'listening' || activePhase === 'recording'
          ? 0.34 + smoothedLevel * 0.38
          : activePhase === 'speaking'
          ? 0.3 + smoothedLevel * 0.42
          : activePhase === 'thinking'
          ? 0.32
          : activePhase === 'wake_standby'
          ? 0.22
          : 0.16;

      const halo = ctx.createRadialGradient(cx, cy, baseR * 0.2, cx, cy, size * 0.49);
      halo.addColorStop(0, `rgba(56, 189, 248, ${haloBoost})`);
      halo.addColorStop(0.55, `rgba(14, 165, 233, ${haloBoost * 0.45})`);
      halo.addColorStop(1, 'rgba(4, 8, 18, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2);
      ctx.fill();

      // Outer precision reticle ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * (activePhase === 'thinking' ? 1.15 : 0.22));
      const outerR = baseR * 1.44 + smoothedLevel * 6;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.stroke();

      // 4 calibrated arc segments on outer ring
      ctx.strokeStyle =
        activePhase === 'listening' || activePhase === 'recording'
          ? 'rgba(125, 211, 252, 0.92)'
          : 'rgba(56, 189, 248, 0.62)';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const start = i * (Math.PI / 2) + 0.18;
        const span = activePhase === 'thinking' ? 0.95 : 0.65;
        ctx.beginPath();
        ctx.arc(0, 0, outerR, start, start + span);
        ctx.stroke();
      }
      ctx.restore();

      // Counter-rotating inner technical ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-t * (activePhase === 'thinking' ? 1.6 : 0.36));
      const midR = baseR * 1.16 + smoothedLevel * 4;
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.52)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([14, 8, 5, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, midR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Reactive radial frequency bars (active when listening, recording, or speaking)
      const bars = 40;
      const barInnerR = baseR * 0.86;
      for (let i = 0; i < bars; i++) {
        const angle = (i / bars) * Math.PI * 2 + t * 0.25;
        const harmonic =
          Math.sin(i * 0.75 + t * 6.5) * 0.5 +
          Math.cos(i * 1.4 - t * 4.2) * 0.5;
        let barLen = 3;
        if (activePhase === 'listening' || activePhase === 'recording') {
          barLen = 5 + Math.abs(harmonic) * (10 + smoothedLevel * 24);
        } else if (activePhase === 'speaking') {
          barLen = 5 + Math.abs(harmonic) * (12 + smoothedLevel * 26);
        } else if (activePhase === 'thinking') {
          const wave = Math.max(0, Math.sin(angle * 2 - t * 5));
          barLen = 4 + wave * 12;
        } else if (activePhase === 'wake_standby') {
          barLen = 3 + Math.abs(Math.sin(t * 2 + i * 0.3)) * 4;
        } else {
          barLen = 2.5 + Math.abs(Math.sin(t * 1.2 + i * 0.2)) * 2.5;
        }

        const x1 = cx + Math.cos(angle) * barInnerR;
        const y1 = cy + Math.sin(angle) * barInnerR;
        const x2 = cx + Math.cos(angle) * (barInnerR + barLen);
        const y2 = cy + Math.sin(angle) * (barInnerR + barLen);

        ctx.strokeStyle =
          activePhase === 'listening' || activePhase === 'recording'
            ? 'rgba(186, 230, 253, 0.92)'
            : activePhase === 'speaking'
            ? 'rgba(56, 189, 248, 0.95)'
            : 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Luminous inner plasma core
      const breath = prefersReducedMotion ? 0 : Math.sin(t * 2.4) * 2.2;
      const coreR = baseR * 0.64 + breath + smoothedLevel * 7;
      const coreGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, coreR);
      coreGrad.addColorStop(0, '#F0F9FF');
      coreGrad.addColorStop(0.35, '#7DD3FC');
      coreGrad.addColorStop(0.75, '#0284C7');
      coreGrad.addColorStop(1, 'rgba(2, 132, 199, 0.08)');

      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();

      // Inner crystal ring
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 0.56, 0, Math.PI * 2);
      ctx.stroke();

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [size]);

  const meta = PHASE_COPY[phase];
  const subHint =
    phase === 'wake_standby' ? `Say "${wakePhrase}" or tap core` : meta.hint;

  return (
    <div className="flex flex-col items-center select-none">
      <button
        type="button"
        onClick={onActivate}
        aria-label={`JARVIS Voice Core: ${meta.label}. ${subHint}`}
        className="group relative flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-4 focus-visible:ring-offset-[#040812] active:scale-[0.97] transition-transform duration-150"
        style={{ width: size, height: size }}
      >
        <canvas
          ref={canvasRef}
          style={{ width: size, height: size }}
          className="pointer-events-none block"
        />
      </button>

      <div className="mt-2 text-center">
        <p className="font-display text-base font-semibold tracking-wide text-sky-100">
          {meta.label}
        </p>
        <p className="mt-0.5 text-xs text-slate-400">{subHint}</p>
      </div>
    </div>
  );
};
