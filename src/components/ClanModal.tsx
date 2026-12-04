import React, { useState } from 'react';
import { Users, X, Copy, LogOut } from 'lucide-react';
import { ClanInfo } from '../../shared/types';

interface ClanModalProps {
  clan: ClanInfo | null;
  onCreate: (name: string, tag: string) => void;
  onJoin: (code: string) => void;
  onLeave: () => void;
  onClose: () => void;
}

export const ClanModal: React.FC<ClanModalProps> = ({
  clan,
  onCreate,
  onJoin,
  onLeave,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);

  const copyInvite = () => {
    if (!clan) return;
    void navigator.clipboard?.writeText(clan.inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      data-ui-panel="true"
      className="fixed inset-0 z-40 flex items-center justify-center overflow-hidden bg-black/65 p-3"
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-[#424852] bg-[#22262c] p-4 text-stone-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-[#343942] pb-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-stone-300" />
            <h2 className="text-base font-bold">Клан и доступ к дому</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#2b3038] p-1 text-stone-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {clan ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-lg border border-[#3a404a] bg-[#1b1e23] p-3">
              <div>
                <div className="text-xs text-[#d4b483]">[{clan.tag}]</div>
                <div className="text-base font-bold text-white">{clan.name}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-stone-400">Код для друзей:</div>
                <button
                  type="button"
                  onClick={copyInvite}
                  className="mt-0.5 inline-flex items-center gap-1 rounded bg-[#2c323b] px-2 py-1 font-mono text-xs font-bold text-stone-100 hover:bg-[#373f4a]"
                >
                  <span>{clan.inviteCode}</span>
                  <Copy className="h-3 w-3" />
                  {copied && <span className="text-[10px] text-[#8fc796]">ОК</span>}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-[#383e47] bg-[#1b1e23] p-2.5">
              <div className="mb-1 text-[11px] text-stone-400">
                Участники ({clan.memberNames.length}):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {clan.memberNames.slice(0, 8).map((m, idx) => (
                  <span
                    key={idx}
                    className="rounded bg-[#292e36] px-2 py-0.5 text-xs text-stone-200"
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onLeave}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#7c3a3a] py-2 text-xs font-bold text-white hover:bg-[#944646]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Выйти из клана
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-stone-400">
              Участники одного клана могут вместе открывать двери, сундуки и строить внутри общего Тотема Привата.
            </p>

            <div className="space-y-2 rounded-lg border border-[#383e47] bg-[#1b1e23] p-3">
              <div className="text-xs font-bold text-stone-200">Создать клан</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={tag}
                  onChange={(e) => setTag(e.target.value.toUpperCase().slice(0, 4))}
                  placeholder="ТЕГ"
                  className="w-20 rounded border border-[#3d434d] bg-[#242830] px-2.5 py-1.5 text-xs font-bold uppercase text-white focus:border-stone-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value.slice(0, 20))}
                  placeholder="Название клана"
                  className="flex-1 rounded border border-[#3d434d] bg-[#242830] px-2.5 py-1.5 text-xs text-white focus:border-stone-400 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={!name.trim() || !tag.trim()}
                onClick={() => onCreate(name, tag)}
                className="w-full rounded-lg bg-[#467a4d] py-2 text-xs font-bold text-white hover:bg-[#528c5a] disabled:opacity-40"
              >
                Создать
              </button>
            </div>

            <div className="space-y-2 rounded-lg border border-[#383e47] bg-[#1b1e23] p-3">
              <div className="text-xs font-bold text-stone-200">Вступить по коду</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 8))}
                  placeholder="Код клана"
                  className="flex-1 rounded border border-[#3d434d] bg-[#242830] px-2.5 py-1.5 font-mono text-xs uppercase text-white focus:border-stone-400 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!code.trim()}
                  onClick={() => onJoin(code)}
                  className="rounded-lg bg-[#4b6b8a] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#597d9e] disabled:opacity-40"
                >
                  Войти
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
