import React from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  ShieldAlert,
  Smartphone,
  Timer,
  X,
} from 'lucide-react';
import type { JarvisAction } from '../types/jarvis';

interface ActionCardProps {
  action: JarvisAction;
  onApprove: (action: JarvisAction) => void;
  onDismiss: (action: JarvisAction) => void;
}

export const ActionCard: React.FC<ActionCardProps> = ({
  action,
  onApprove,
  onDismiss,
}) => {
  const Icon =
    action.type === 'set_timer_or_reminder'
      ? Timer
      : action.type === 'open_android_app'
      ? ExternalLink
      : Smartphone;

  const statusMeta = {
    pending_permission: {
      text: 'Approval required',
      color: 'text-amber-300',
      StatusIcon: ShieldAlert,
    },
    executed: {
      text: 'Executed',
      color: 'text-sky-300',
      StatusIcon: Check,
    },
    failed: {
      text: 'Needs device support',
      color: 'text-rose-300',
      StatusIcon: AlertTriangle,
    },
    dismissed: {
      text: 'Declined',
      color: 'text-slate-400',
      StatusIcon: X,
    },
  }[action.status];

  const StatusIcon = statusMeta.StatusIcon;
  const directLaunchHref = action.intentUrl || action.fallbackUrl;

  return (
    <div className="mt-3 rounded-xl border border-sky-400/18 bg-[#071124] p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/12 text-sky-300">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-100 leading-snug">
              {action.label}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <span className={`inline-flex items-center gap-1 font-medium ${statusMeta.color}`}>
                <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {statusMeta.text}
              </span>
              {action.resultMessage && (
                <>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="text-slate-400">{action.resultMessage}</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {action.status === 'pending_permission' && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onApprove(action)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Allow & Run
          </button>
          <button
            type="button"
            onClick={() => onDismiss(action)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            Decline
          </button>
        </div>
      )}

      {action.status === 'executed' && directLaunchHref && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <a
            href={directLaunchHref}
            target={directLaunchHref.startsWith('http') ? '_blank' : undefined}
            rel={directLaunchHref.startsWith('http') ? 'noopener noreferrer' : undefined}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/12 px-3 py-1.5 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/20 whitespace-nowrap"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Open Directly
          </a>
          {action.fallbackUrl && action.fallbackUrl !== directLaunchHref && (
            <a
              href={action.fallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-slate-400 underline-offset-4 hover:text-sky-300 hover:underline whitespace-nowrap"
            >
              Web Fallback
            </a>
          )}
        </div>
      )}
    </div>
  );
};
