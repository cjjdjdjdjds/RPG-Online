import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Minimize2 } from 'lucide-react';
import { ChatMessage } from '../../shared/types';

interface ChatBoxProps {
  messages: ChatMessage[];
  hasClan: boolean;
  isTouch: boolean;
  inputRef: React.RefObject<HTMLInputElement>;
  onSend: (channel: 'global' | 'clan', text: string) => void;
}

export const ChatBox: React.FC<ChatBoxProps> = ({
  messages,
  hasClan,
  isTouch,
  inputRef,
  onSend,
}) => {
  const [collapsed, setCollapsed] = useState(isTouch);
  const [channel, setChannel] = useState<'global' | 'clan'>('global');
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, collapsed]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) {
      inputRef.current?.blur();
      return;
    }
    onSend(channel, draft);
    setDraft('');
    inputRef.current?.blur();
  };

  if (collapsed) {
    return (
      <button
        type="button"
        data-ui-panel="true"
        onClick={() => setCollapsed(false)}
        className="fixed bottom-24 left-3 z-30 flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/85 px-3 py-2 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur-md hover:border-amber-400/60 md:bottom-4"
      >
        <MessageSquare className="h-4 w-4 text-amber-400" />
        <span>Чат ({messages.length})</span>
      </button>
    );
  }

  return (
    <div
      data-ui-panel="true"
      className="fixed bottom-24 left-3 z-30 flex w-72 flex-col rounded-2xl border border-slate-700/75 bg-slate-950/80 shadow-2xl backdrop-blur-md sm:w-80 md:bottom-4"
    >
      <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setChannel('global')}
            className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition ${
              channel === 'global'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            МИР
          </button>
          {hasClan && (
            <button
              type="button"
              onClick={() => setChannel('clan')}
              className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition ${
                channel === 'clan'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              КЛАН
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          title="Свернуть чат"
        >
          <Minimize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div
        ref={listRef}
        className="max-h-36 min-h-[96px] space-y-1 overflow-y-auto px-3 py-2 text-xs"
      >
        {messages.length === 0 ? (
          <div className="text-slate-500">Сообщений пока нет. Нажмите Enter, чтобы написать!</div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="leading-snug break-words">
              {m.channel === 'raid' ? (
                <span className="font-bold text-rose-400">{m.text}</span>
              ) : m.channel === 'kill' ? (
                <span className="font-semibold text-amber-300">{m.text}</span>
              ) : m.channel === 'system' ? (
                <span className="text-emerald-300/90">{m.text}</span>
              ) : (
                <>
                  {m.channel === 'clan' && (
                    <span className="mr-1 rounded bg-sky-500/20 px-1 text-[10px] font-bold text-sky-300">
                      КЛАН
                    </span>
                  )}
                  {m.clanTag && (
                    <span className="mr-1 font-bold text-amber-400">[{m.clanTag}]</span>
                  )}
                  <span className="font-bold text-slate-200">{m.senderName}: </span>
                  <span className="text-slate-300">{m.text}</span>
                </>
              )}
            </div>
          ))
        )}
      </div>

      <form onSubmit={submit} className="flex items-center gap-1.5 border-t border-slate-800/80 p-2">
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={channel === 'clan' ? 'Сообщение клану...' : 'Написать в чат [Enter]...'}
          maxLength={200}
          className="flex-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        />
        <button
          type="submit"
          className="flex h-7 w-8 items-center justify-center rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
};
