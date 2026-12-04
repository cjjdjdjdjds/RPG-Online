import React, { useState } from 'react';
import { Shield, Users, X, Copy, LogOut } from 'lucide-react';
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
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-sky-400" />
            <h2 className="text-lg font-extrabold text-white">Клан и Доступ к Базе</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {clan ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs font-black text-amber-300">
                    [{clan.tag}]
                  </span>
                  <h3 className="mt-1 text-xl font-bold text-white">{clan.name}</h3>
                </div>
                <Shield className="h-8 w-8 text-sky-400" />
              </div>

              <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-950/70 px-3 py-2">
                <div>
                  <div className="text-[11px] text-slate-400">Код приглашения друзей:</div>
                  <div className="font-mono text-base font-black tracking-widest text-emerald-400">
                    {clan.inviteCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={copyInvite}
                  className="flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copied ? 'Скопировано!' : 'Копировать'}
                </button>
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-bold uppercase text-slate-400">
                Участники ({clan.memberNames.length}) — общие двери, сундуки и Тотем Привата:
              </div>
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                {clan.memberNames.map((m, idx) => (
                  <div key={idx} className="flex items-center justify-between text-sm text-slate-200">
                    <span>👤 {m}</span>
                    {idx === 0 && (
                      <span className="text-[11px] font-bold text-amber-400">Лидер</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onLeave}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 py-2.5 text-sm font-bold text-rose-300 hover:bg-rose-900/50"
            >
              <LogOut className="h-4 w-4" />
              Покинуть клан
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <p className="text-xs text-slate-400">
              Соклановцы не наносят друг другу урон в PvP, могут вместе открывать запертые двери, пользоваться сундуками и строить внутри вашего{' '}
              <span className="font-semibold text-amber-300">Тотема Привата</span>!
            </p>

            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs font-bold uppercase text-amber-400">Создать новый клан</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={tag}
                  onChange={(e) => setTag(e.target.value.toUpperCase().slice(0, 4))}
                  placeholder="ТЕГ (4 симв.)"
                  className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold uppercase text-white focus:border-amber-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value.slice(0, 20))}
                  placeholder="Название клана"
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={!name.trim() || !tag.trim()}
                onClick={() => onCreate(name, tag)}
                className="w-full rounded-lg bg-amber-500 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
              >
                Основать клан
              </button>
            </div>

            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs font-bold uppercase text-sky-400">Вступить по коду друга</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 8))}
                  placeholder="Код (напр. K7X9P)"
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs uppercase text-white focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!code.trim()}
                  onClick={() => onJoin(code)}
                  className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
                >
                  Вступить
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
