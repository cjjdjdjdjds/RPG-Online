import React, { useState } from 'react';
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
        className="fixed bottom-20 left-2.5 z-30 flex items-center gap-1.5 rounded-lg border border-[#3d434d] bg-[#20242a]/90 px-2.5 py-1.5 text-xs font-semibold text-stone-200 shadow md:bottom-3"
      >
        <MessageSquare className="h-3.5 w-3.5 text-stone-300" />
        <span>Чат</span>
      </button>
    );
  }

  const visibleMessages = messages.slice(-5);

  return (
    <div
      data-ui-panel="true"
      className="fixed bottom-20 left-2.5 z-30 flex w-64 flex-col overflow-hidden rounded-xl border border-[#3d434d] bg-[#20242a]/92 shadow-xl sm:w-72 md:bottom-3"
    >
      <div className="flex items-center justify-between border-b border-[#323740] px-2.5 py-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setChannel('global')}
            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
              channel === 'global' ? 'bg-[#467a4d] text-white' : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            Общий
          </button>
          {hasClan && (
            <button
              type="button"
              onClick={() => setChannel('clan')}
              className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                channel === 'clan' ? 'bg-[#4b6b8a] text-white' : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Клан
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          className="rounded p-0.5 text-stone-400 hover:text-white"
        >
          <Minimize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-1 overflow-hidden px-2.5 py-1.5 text-[11px]">
        {visibleMessages.length === 0 ? (
          <div className="text-stone-500">Чат пуст</div>
        ) : (
          visibleMessages.map((m) => (
            <div key={m.id} className="truncate leading-tight">
              {m.channel === 'raid' ? (
                <span className="font-bold text-[#e08282]">{m.text}</span>
              ) : m.channel === 'kill' ? (
                <span className="text-[#d4b483]">{m.text}</span>
              ) : m.channel === 'system' ? (
                <span className="text-stone-400">{m.text}</span>
              ) : (
                <>
                  {m.clanTag && <span className="mr-1 font-bold text-[#d4b483]">[{m.clanTag}]</span>}
                  <span className="font-bold text-stone-200">{m.senderName}: </span>
                  <span className="text-stone-300">{m.text}</span>
                </>
              )}
            </div>
          ))
        )}
      </div>

      <form onSubmit={submit} className="flex items-center gap-1 border-t border-[#323740] p-1.5">
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Сообщение..."
          maxLength={160}
          className="flex-1 rounded border border-[#3d434d] bg-[#171a1f] px-2 py-1 text-xs text-stone-100 placeholder-stone-500 focus:border-stone-400 focus:outline-none"
        />
        <button
          type="submit"
          className="flex h-6 w-7 items-center justify-center rounded bg-[#467a4d] text-white hover:bg-[#528c5a]"
        >
          <Send className="h-3 w-3" />
        </button>
      </form>
    </div>
  );
};
