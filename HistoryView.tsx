import React, { useMemo, useState } from 'react';
import {
  Download,
  MessageSquarePlus,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { ChatSession } from '../types/jarvis';

interface HistoryViewProps {
  sessions: ChatSession[];
  activeSessionId: string;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onDeleteSession: (sessionId: string) => void;
  onClearAll: () => void;
  onSpeakText: (text: string) => void;
}

function formatDate(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  onClearAll,
  onSpeakText,
}) => {
  const [search, setSearch] = useState('');

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.messages.some((m) => m.text.toLowerCase().includes(q))
    );
  }, [sessions, search]);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(sessions, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jarvis-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  return (
    <div className="space-y-6 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Conversation History
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Stored locally on your device · {sessions.length} session{sessions.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onNewSession}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
          >
            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            New Chat
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-sky-400/20 bg-[#0B1528] px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-400/40 whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export
          </button>
          {sessions.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20 whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Clear All
            </button>
          )}
        </div>
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
          aria-hidden="true"
        />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search Hindi, Hinglish, or English transcripts..."
          className="min-h-[44px] w-full rounded-xl border border-sky-400/16 bg-[#0B1528] pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
        />
      </div>

      {filteredSessions.length === 0 ? (
        <div className="rounded-2xl border border-sky-400/12 bg-[#0B1528]/70 px-5 py-8 text-center text-sm text-slate-400">
          No matching conversations found.
        </div>
      ) : (
        <div className="divide-y divide-sky-400/10 rounded-2xl border border-sky-400/14 bg-[#0B1528]">
          {filteredSessions.map((session) => {
            const isCurrent = session.id === activeSessionId;
            const lastAssistant = [...session.messages]
              .reverse()
              .find((m) => m.role === 'assistant');

            return (
              <div
                key={session.id}
                className={`flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                  isCurrent ? 'bg-sky-500/10' : 'hover:bg-[#101E38]/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSession(session.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <p className="truncate font-display text-sm font-semibold text-slate-100">
                      {session.title}
                    </p>
                    {isCurrent && (
                      <span className="text-xs font-medium text-sky-400">· Active</span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400">
                    {lastAssistant?.text || 'Empty conversation'}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-500">
                    <span>{formatDate(session.updatedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{session.messages.length} messages</span>
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {lastAssistant && (
                    <button
                      type="button"
                      onClick={() => onSpeakText(lastAssistant.text)}
                      aria-label="Replay last JARVIS response"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/16 text-sky-300 hover:bg-sky-500/15"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteSession(session.id)}
                    aria-label={`Delete conversation ${session.title}`}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 text-slate-400 hover:border-rose-500/30 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
