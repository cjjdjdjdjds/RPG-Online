import React, { useEffect, useState } from 'react';
import {
  Compass,
  Database,
  Gamepad2,
  Globe,
  HelpCircle,
  Shield,
  Sword,
  Trophy,
  Users,
} from 'lucide-react';
import { SKIN_COLORS } from '../../shared/constants';
import { InputMode, LeaderboardEntry } from '../../shared/types';
import { PlayMode } from '../engine/gameClient';

interface ServerStatus {
  onlineCount: number;
  onlineNames: string[];
  db?: {
    mode: 'turso' | 'local';
    connected: boolean;
    providerLabel: string;
  };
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
        // ignore offline preview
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
      ? '🎮 Автоопределён: Геймпад'
      : detectedInput === 'touch'
      ? '📱 Автоопределено: Сенсорное (Мобильное)'
      : '⌨️ Автоопределено: Клавиатура + Мышь';

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-y-auto bg-[#070b14] p-4 text-slate-100">
      {/* Atmospheric Radial Background Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-amber-500/15 blur-[120px]" />
        <div className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-sky-500/15 blur-[120px]" />
        <div className="absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-500/10 blur-[110px]" />
      </div>

      <div className="relative z-10 w-full max-w-4xl rounded-3xl border border-slate-800/90 bg-slate-950/85 p-5 shadow-2xl backdrop-blur-xl sm:p-8">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-300">
              <span>⚔️ 2D SURVIVAL ONLINE · РЕЙДЫ · ШАХТЫ · ЭЛИТРЫ</span>
            </div>
            <h1 className="mt-2 bg-gradient-to-r from-amber-300 via-white to-sky-300 bg-clip-text text-4xl font-black tracking-tight text-transparent sm:text-5xl">
              CMP
            </h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              Строй защищённые базы, спускайся в глубокие шахты, летай на Элитрах, сражайся со щитами и Тотемами Бессмертия!
            </p>
          </div>

          {/* Live Server & DB Badges */}
          <div className="flex flex-col items-end gap-1.5 text-xs">
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-3 py-1.5 font-bold text-emerald-300">
              <Users className="h-4 w-4" />
              <span>Игроков онлайн: {status ? status.onlineCount : '—'}</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1 text-[11px] text-slate-300">
              <Database className="h-3.5 w-3.5 text-sky-400" />
              <span>{status?.db?.providerLabel || 'Turso libSQL Ready'}</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1 text-[11px] text-amber-300">
              <Gamepad2 className="h-3.5 w-3.5" />
              <span>{inputLabel}</span>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => setTab('play')}
            className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition sm:text-sm ${
              tab === 'play'
                ? 'bg-amber-500 text-slate-950 shadow-lg'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Sword className="h-4 w-4" />
            Играть
          </button>
          <button
            type="button"
            onClick={() => setTab('leaderboard')}
            className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition sm:text-sm ${
              tab === 'leaderboard'
                ? 'bg-amber-500 text-slate-950 shadow-lg'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Trophy className="h-4 w-4" />
            Лидеры Сервера
          </button>
          <button
            type="button"
            onClick={() => setTab('guide')}
            className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition sm:text-sm ${
              tab === 'guide'
                ? 'bg-amber-500 text-slate-950 shadow-lg'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <HelpCircle className="h-4 w-4" />
            Гайд и Управление
          </button>
        </div>

        {tab === 'play' && (
          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-12">
            {/* Character Setup */}
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/65 p-5 md:col-span-5">
              <div>
                <label className="mb-1.5 block text-xs font-extrabold uppercase tracking-wider text-slate-400">
                  Никнейм Выжившего
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value.slice(0, 18))}
                  placeholder="Введите ваш ник..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-bold text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-2 block text-xs font-extrabold uppercase tracking-wider text-slate-400">
                  Облик Персонажа
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {SKIN_COLORS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSkin(s.id)}
                      className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 transition ${
                        skin === s.id
                          ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                      }`}
                    >
                      <span
                        className="h-7 w-7 rounded-full border-2 border-white/80 shadow"
                        style={{ backgroundColor: s.body }}
                      />
                      <span className="truncate text-[10px] font-bold text-slate-300">
                        {s.name.split(' ')[0]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Mode Launch Cards */}
            <div className="flex flex-col justify-between gap-4 md:col-span-7">
              {/* Online Multiplayer CTA */}
              <div className="rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-500/15 via-slate-900 to-slate-900 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-lg font-black text-white">
                      <Globe className="h-5 w-5 text-amber-400" />
                      <span>Мультиплеер Онлайн</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      Единый живой мир с реальными игроками, чатом в реальном времени, кланами, сохранением домов в БД Turso, эпическим PvP и рейдами чужих баз!
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onStartGame('online', name.trim() || 'Выживший', skin)}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 py-3.5 text-base font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110 active:scale-[0.99]"
                >
                  <span>🌐 ИГРАТЬ ОНЛАЙН</span>
                </button>
              </div>

              {/* Singleplayer Mode CTA */}
              <div className="rounded-2xl border border-sky-500/35 bg-gradient-to-br from-sky-500/10 via-slate-900 to-slate-900 p-5">
                <div className="flex items-center gap-2 text-base font-extrabold text-white">
                  <Compass className="h-5 w-5 text-sky-400" />
                  <span>Одиночный Режим (Обучение и Выживание)</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Локальный мир без задержки: познакомьтесь с крафтами, спуститесь в Шахты, испытайте Элитры с фейерверками, Тотем Бессмертия против ботов-дуэлянтов и зарейдите 3 крепости мародёров!
                </p>
                <button
                  type="button"
                  onClick={() => onStartGame('singleplayer', name.trim() || 'Выживший', skin)}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400/60 bg-sky-500/20 py-2.5 text-sm font-extrabold text-sky-200 transition hover:bg-sky-500 hover:text-slate-950"
                >
                  <span>🧭 ЗАПУСТИТЬ ОДИНОЧНЫЙ РЕЖИМ</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'leaderboard' && (
          <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <h2 className="mb-3 text-base font-extrabold text-amber-300">
              🏆 Лучшие Воины и Рейдеры CMP (БД Turso)
            </h2>
            {leaders.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-400">
                Станьте первым легендой сервера — зайдите в онлайн-режим!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Игрок</th>
                      <th className="py-2 pr-3">Побед в PvP</th>
                      <th className="py-2 pr-3">Успешных Рейдов</th>
                      <th className="py-2">Время в мире</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {leaders.map((l, idx) => (
                      <tr key={idx} className="text-slate-200">
                        <td className="py-2 pr-3 font-bold text-amber-400">{idx + 1}</td>
                        <td className="py-2 pr-3 font-bold">
                          {l.clanTag && (
                            <span className="mr-1 text-sky-400">[{l.clanTag}]</span>
                          )}
                          {l.name}
                        </td>
                        <td className="py-2 pr-3 font-semibold text-rose-400">⚔️ {l.kills}</td>
                        <td className="py-2 pr-3 font-semibold text-orange-300">
                          💣 {l.raidsCompleted}
                        </td>
                        <td className="py-2 text-slate-400">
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
          <div className="mt-6 grid grid-cols-1 gap-4 text-xs leading-relaxed text-slate-300 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <h3 className="mb-2 flex items-center gap-1.5 text-sm font-extrabold text-amber-300">
                <Gamepad2 className="h-4 w-4" /> Управление (Автоопределение)
              </h3>
              <ul className="space-y-1.5">
                <li>
                  <b>ПК:</b> <kbd className="rounded bg-slate-800 px-1">WASD</kbd> движение,{' '}
                  <b>ЛКМ</b> удар/стройка, <b>ПКМ</b> блок щитом,{' '}
                  <kbd className="rounded bg-slate-800 px-1">Пробел</kbd> рывок / полёт на Элитрах,{' '}
                  <kbd className="rounded bg-slate-800 px-1">E</kbd> двери/сундуки/шахта,{' '}
                  <kbd className="rounded bg-slate-800 px-1">F</kbd> смена левой руки,{' '}
                  <kbd className="rounded bg-slate-800 px-1">Tab</kbd> крафт.
                </li>
                <li>
                  <b>Геймпад:</b> Левый стик — ход, Правый стик — прицел, <b>RT</b> — атака,{' '}
                  <b>LT</b> — щит, <b>A</b> — Элитры/рывок, <b>X</b> — действие, <b>Y</b> — крафт,{' '}
                  <b>D-Pad Up</b> — левая рука + вибрация!
                </li>
                <li>
                  <b>Мобильное:</b> Автоматически включает два джойстика и кнопки Щита, Элитр и Действия!
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <h3 className="mb-2 flex items-center gap-1.5 text-sm font-extrabold text-rose-300">
                <Shield className="h-4 w-4" /> Защита Домов и Рейды
              </h3>
              <ul className="space-y-1.5">
                <li>
                  <b>Тотем Привата:</b> Защищает ваш дом от поломки кирками и топорами! Чужаки не могут ломать стены вручную и открывать ваши двери/сундуки.
                </li>
                <li>
                  <b>Рейды:</b> Для штурма чужого дома скрафтите <b>Огненные бомбы</b> (против дерева),{' '}
                  <b>Связки динамита</b>, <b>C4</b> или <b>Ракетницу</b>! Взрыв включает <b>Рейд-Блок (60с)</b>, не давая врагу мгновенно застроиться.
                </li>
                <li>
                  <b>Крыши:</b> Накройте дом крышей, чтобы враги на Элитрах не залетели внутрь без взрыва!
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <h3 className="mb-2 text-sm font-extrabold text-yellow-300">
                🗿 Эпическое PvP: Щиты, Тотемы и Элитры
              </h3>
              <ul className="space-y-1.5">
                <li>
                  <b>Щиты и Парирование:</b> Блокируют удары и стрелы спереди. Идеальный блок в момент удара оглушает врага! Внимание: <b>Боевые Молоты и Топоры</b> пробивают щит на 3.5 сек!
                </li>
                <li>
                  <b>Тотем Бессмертия:</b> Положите в левую руку <kbd className="rounded bg-slate-800 px-1">F</kbd>. При смертельном уроне спасает жизнь, даёт Золотые Сердца поглощения и Регенерацию!
                </li>
                <li>
                  <b>Элитры + Фейерверк:</b> Наденьте Элитры, нажмите Пробел (или встаньте на Небесный Шпиль) и ускоряйтесь реактивными фейерверками!
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <h3 className="mb-2 text-sm font-extrabold text-sky-300">
                ⛏️ Шахты, Структуры и Боссы
              </h3>
              <ul className="space-y-1.5">
                <li>
                  Найдите на карте <b>Спуски в Шахту (⛏️)</b> и нажмите Действие, чтобы попасть в подземный мир с залежами железа, серы, золота, алмазов и обсидиана!
                </li>
                <li>
                  В центре подземных шахт обитает босс <b>Хранитель Глубин</b>, охраняющий древнюю сокровищницу с Тотемами Бессмертия и Ядрами Глубин.
                </li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
