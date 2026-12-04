import React, { useEffect, useState } from 'react';
import { Compass, Gamepad2, Globe, HelpCircle, Trophy, Users } from 'lucide-react';
import { SKIN_COLORS } from '../../shared/constants';
import { InputMode, LeaderboardEntry } from '../../shared/types';
import { PlayMode } from '../engine/gameClient';

interface ServerStatus {
  onlineCount: number;
}

interface MainMenuProps {
  initialName: string;
  initialSkin: string;
  detectedInput: InputMode;
  onStartGame: (mode: PlayMode, name: string, skin: string) => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  initialName,
  initialSkin,
  detectedInput,
  onStartGame,
}) => {
  const [name, setName] = useState(initialName);
  const [skin, setSkin] = useState(initialSkin);
  const [tab, setTab] = useState<'play' | 'leaderboard' | 'guide'>('play');
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [leaders, setLeaders] = useState<LeaderboardEntry[]>([]);

  useEffect(() => {
    let active = true;
    const loadStatus = async () => {
      try {
        const r = await fetch('/api/status');
        if (r.ok) {
          const data = await r.json();
          if (active) setStatus(data);
        }
      } catch {
        // ignore
      }
    };
    void loadStatus();
    const t = setInterval(loadStatus, 5000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    if (tab !== 'leaderboard') return;
    fetch('/api/leaderboard')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.entries)) setLeaders(d.entries);
      })
      .catch(() => {});
  }, [tab]);

  const inputLabel =
    detectedInput === 'gamepad'
      ? 'Геймпад'
      : detectedInput === 'touch'
      ? 'Сенсорное управление'
      : 'Клавиатура и мышь';

  return (
    <div className="h-screen w-full overflow-y-auto overscroll-contain touch-pan-y bg-[#191c20] px-4 py-5 text-stone-100 sm:py-8">
      <div className="mx-auto w-full max-w-3xl rounded-2xl border border-[#343a42] bg-[#22262c] p-5 shadow-xl sm:p-7">
        {/* Clean Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#323840] pb-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-stone-100 sm:text-4xl">
              CMP
            </h1>
            <p className="mt-0.5 text-xs text-stone-400 sm:text-sm">
              2D выживание онлайн — крафт, строительство, шахты, рейды и PvP
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5 rounded-lg border border-[#3a424c] bg-[#1b1e23] px-3 py-1.5 font-semibold text-stone-200">
              <Users className="h-3.5 w-3.5 text-[#6ea876]" />
              <span>Онлайн: {status ? status.onlineCount : '—'}</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-[#3a424c] bg-[#1b1e23] px-3 py-1.5 text-stone-300">
              <Gamepad2 className="h-3.5 w-3.5 text-stone-400" />
              <span>{inputLabel}</span>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('play')}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition sm:text-sm ${
              tab === 'play'
                ? 'bg-[#467a4d] text-white'
                : 'bg-[#1b1e23] text-stone-300 hover:bg-[#2c313a]'
            }`}
          >
            Играть
          </button>
          <button
            type="button"
            onClick={() => setTab('leaderboard')}
            className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition sm:text-sm ${
              tab === 'leaderboard'
                ? 'bg-[#467a4d] text-white'
                : 'bg-[#1b1e23] text-stone-300 hover:bg-[#2c313a]'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            Таблица лидеров
          </button>
          <button
            type="button"
            onClick={() => setTab('guide')}
            className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition sm:text-sm ${
              tab === 'guide'
                ? 'bg-[#467a4d] text-white'
                : 'bg-[#1b1e23] text-stone-300 hover:bg-[#2c313a]'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            Как играть
          </button>
        </div>

        {tab === 'play' && (
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-12">
            {/* Character Setup */}
            <div className="space-y-4 rounded-xl border border-[#323840] bg-[#1b1e23] p-4 md:col-span-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-300">
                  Имя персонажа
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value.slice(0, 18))}
                  placeholder="Введите ник..."
                  className="w-full rounded-lg border border-[#3d444f] bg-[#242930] px-3 py-2 text-sm font-semibold text-white placeholder-stone-500 focus:border-stone-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-stone-300">
                  Цвет персонажа
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {SKIN_COLORS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSkin(s.id)}
                      className={`flex flex-col items-center gap-1 rounded-lg border p-2 transition ${
                        skin === s.id
                          ? 'border-[#b5834e] bg-[#302b25]'
                          : 'border-[#2f353d] bg-[#242830] hover:border-stone-500'
                      }`}
                    >
                      <span
                        className="h-6 w-6 rounded-full border border-white/60"
                        style={{ backgroundColor: s.body }}
                      />
                      <span className="truncate text-[10px] font-medium text-stone-300">
                        {s.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Game Modes */}
            <div className="flex flex-col justify-between gap-3 md:col-span-7">
              <div className="rounded-xl border border-[#3a4a3d] bg-[#1d241f] p-4">
                <div className="flex items-center gap-2 text-base font-bold text-white">
                  <Globe className="h-4 w-4 text-[#78ad7f]" />
                  <span>Сетевая игра (Онлайн)</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-stone-300">
                  Общий сервер со всеми игроками, чатом в реальном времени, кланами, защитой построек и рейдами баз.
                </p>
                <button
                  type="button"
                  onClick={() => onStartGame('online', name.trim() || 'Выживший', skin)}
                  className="mt-3 w-full rounded-lg bg-[#467a4d] py-3 text-sm font-bold text-white transition hover:bg-[#528c5a] active:scale-[0.99]"
                >
                  Играть онлайн
                </button>
              </div>

              <div className="rounded-xl border border-[#343a42] bg-[#1b1e23] p-4">
                <div className="flex items-center gap-2 text-base font-bold text-white">
                  <Compass className="h-4 w-4 text-[#c9955d]" />
                  <span>Одиночный режим</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-stone-400">
                  Спокойное выживание для знакомства с игрой: добыча ресурсов, крафт, строительство, шахты и сундук со снаряжением у спавна.
                </p>
                <button
                  type="button"
                  onClick={() => onStartGame('singleplayer', name.trim() || 'Выживший', skin)}
                  className="mt-3 w-full rounded-lg border border-[#4c5563] bg-[#2a3038] py-2.5 text-sm font-bold text-stone-100 transition hover:bg-[#353c46]"
                >
                  Запустить одиночный режим
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'leaderboard' && (
          <div className="mt-5 rounded-xl border border-[#323840] bg-[#1b1e23] p-4">
            <h2 className="mb-3 text-sm font-bold text-stone-200">Таблица лидеров</h2>
            {leaders.length === 0 ? (
              <div className="py-6 text-center text-xs text-stone-400">
                Пока нет записей. Зайдите в онлайн-режим первым!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#2e343d] text-stone-400">
                    <tr>
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Игрок</th>
                      <th className="py-2 pr-3">Побед</th>
                      <th className="py-2 pr-3">Рейдов</th>
                      <th className="py-2">Время</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#282d35]">
                    {leaders.slice(0, 10).map((l, idx) => (
                      <tr key={idx} className="text-stone-200">
                        <td className="py-2 pr-3 font-bold text-stone-400">{idx + 1}</td>
                        <td className="py-2 pr-3 font-semibold">
                          {l.clanTag && <span className="mr-1 text-[#d4b483]">[{l.clanTag}]</span>}
                          {l.name}
                        </td>
                        <td className="py-2 pr-3">{l.kills}</td>
                        <td className="py-2 pr-3">{l.raidsCompleted}</td>
                        <td className="py-2 text-stone-400">
                          {Math.max(1, Math.round(l.playSeconds / 60))} мин.
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'guide' && (
          <div className="mt-5 grid grid-cols-1 gap-3 text-xs leading-relaxed text-stone-300 sm:grid-cols-2">
            <div className="rounded-xl border border-[#323840] bg-[#1b1e23] p-3.5">
              <h3 className="mb-1.5 font-bold text-white">Управление</h3>
              <p>
                <b>ПК:</b> WASD — ходьба, ЛКМ — удар/стройка, ПКМ — щит, Пробел — рывок или Элитры, E — действие, F — левая рука, Tab — крафт.
              </p>
              <p className="mt-1">
                <b>Геймпад и Телефон:</b> определяются и переключаются автоматически.
              </p>
            </div>
            <div className="rounded-xl border border-[#323840] bg-[#1b1e23] p-3.5">
              <h3 className="mb-1.5 font-bold text-white">Приват и Рейды</h3>
              <p>
                Поставьте <b>Тотем Привата</b>, чтобы никто не мог ломать ваши стены киркой. Рейдить чужие дома можно только взрывчаткой (Огненные бомбы, Динамит, C4, Ракеты).
              </p>
            </div>
            <div className="rounded-xl border border-[#323840] bg-[#1b1e23] p-3.5">
              <h3 className="mb-1.5 font-bold text-white">Щиты, Тотемы и Элитры</h3>
              <p>
                Боевые молоты и топоры пробивают блок щита. <b>Тотем Бессмертия</b> в левой руке [F] спасает от гибели. <b>Элитры</b> позволяют летать с ускорением фейерверками.
              </p>
            </div>
            <div className="rounded-xl border border-[#323840] bg-[#1b1e23] p-3.5">
              <h3 className="mb-1.5 font-bold text-white">Шахты</h3>
              <p>
                Ищите на карте входы в шахту (⛏️) — под землёй находятся залежи железа, серы для взрывчатки, золота, алмазов и обсидиана.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
