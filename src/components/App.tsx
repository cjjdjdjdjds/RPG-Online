import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, LogOut, RotateCcw, X } from 'lucide-react';
import { ChatMessage, InputMode, InputModePreference, WorldSnapshot } from '../../shared/types';
import { soundEngine } from '../audio/soundEngine';
import { GameClient, PlayMode } from '../engine/gameClient';
import { InputManager } from '../engine/inputManager';
import { ChatBox } from './ChatBox';
import { ClanModal } from './ClanModal';
import { CraftingModal } from './CraftingModal';
import { HUD } from './HUD';
import { MainMenu } from './MainMenu';
import { TouchControls } from './TouchControls';
import { WorldMapModal } from './WorldMapModal';

const PROFILE_KEY = 'cmp_player_profile_v1';

export const App: React.FC = () => {
  const savedProfile = (() => {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return { name: '', skin: 'amber' };
  })();

  const [inGame, setInGame] = useState(false);
  const [playMode, setPlayMode] = useState<PlayMode>('online');
  const [playerName, setPlayerName] = useState<string>(savedProfile.name || '');
  const [playerSkin, setPlayerSkin] = useState<string>(savedProfile.skin || 'amber');

  const [snapshot, setSnapshot] = useState<WorldSnapshot | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [dbMode, setDbMode] = useState<string>('turso');
  const [pingMs, setPingMs] = useState(0);

  const [inputMode, setInputMode] = useState<InputMode>('keyboard');
  const [inputPref, setInputPref] = useState<InputModePreference>('auto');
  const [activeSlot, setActiveSlot] = useState(0);
  const [muted, setMuted] = useState(false);

  const [activeModal, setActiveModal] = useState<
    null | 'craft' | 'build' | 'map' | 'clan' | 'settings'
  >(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const clientRef = useRef<GameClient | null>(null);
  const inputMgrRef = useRef<InputManager | null>(null);

  // Initialize global auto-detecting InputManager once
  if (!inputMgrRef.current && typeof window !== 'undefined') {
    inputMgrRef.current = new InputManager({
      onModeChanged: (m) => setInputMode(m),
      onSpacePressed: () => clientRef.current?.triggerSpace(),
      onInteractPressed: () => clientRef.current?.triggerInteract(),
      onSwapOffhand: () => clientRef.current?.swapOffhand(),
      onToggleInventory: () =>
        setActiveModal((prev) => (prev === 'craft' ? null : 'craft')),
      onToggleBuild: () =>
        setActiveModal((prev) => (prev === 'build' ? null : 'build')),
      onToggleMap: () =>
        setActiveModal((prev) => (prev === 'map' ? null : 'map')),
      onToggleClan: () =>
        setActiveModal((prev) => (prev === 'clan' ? null : 'clan')),
      onFocusChat: () => {
        setTimeout(() => chatInputRef.current?.focus(), 10);
      },
      onEscape: () =>
        setActiveModal((prev) => (prev !== null ? null : 'settings')),
    });
  }

  useEffect(() => {
    if (inputMgrRef.current) {
      setInputMode(inputMgrRef.current.getEffectiveMode());
    }
  }, []);

  // Auto-open Craft/Chest modal when server reports openChest!
  useEffect(() => {
    if (snapshot?.openChest && activeModal === null) {
      setActiveModal('craft');
    }
  }, [snapshot?.openChest, activeModal]);

  useEffect(() => {
    if (inputMgrRef.current) {
      inputMgrRef.current.uiBlocked = activeModal !== null;
    }
  }, [activeModal]);

  // Sync active hotbar slot from InputManager (wheel / digits / gamepad LB-RB)
  useEffect(() => {
    if (!inGame) return;
    const t = setInterval(() => {
      if (inputMgrRef.current) {
        const s = inputMgrRef.current.getActiveSlot();
        setActiveSlot((prev) => (prev !== s ? s : prev));
      }
    }, 60);
    return () => clearInterval(t);
  }, [inGame]);

  const startGame = (mode: PlayMode, name: string, skin: string) => {
    soundEngine.unlock();
    setPlayerName(name);
    setPlayerSkin(skin);
    setPlayMode(mode);
    setActiveModal(null);
    setSnapshot(null);

    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify({ name, skin }));
    } catch {
      // ignore
    }

    clientRef.current?.destroy();
    const client = new GameClient(mode, name, skin, inputMgrRef.current!, {
      onSnapshot: (snap) => setSnapshot(snap),
      onChatListChanged: (msgs) => setChatMessages(msgs),
      onConnectionChanged: (st, db) => {
        setConnStatus(st);
        if (db) setDbMode(db);
      },
      onPingUpdated: (ms) => setPingMs(ms),
    });
    clientRef.current = client;
    setInGame(true);
  };

  useEffect(() => {
    if (inGame && canvasRef.current && clientRef.current) {
      clientRef.current.attachCanvas(canvasRef.current);
    }
  }, [inGame]);

  useEffect(() => {
    return () => {
      clientRef.current?.destroy();
    };
  }, []);

  const exitToMenu = () => {
    clientRef.current?.destroy();
    clientRef.current = null;
    setActiveModal(null);
    setInGame(false);
  };

  const handleSelectSlot = (idx: number) => {
    inputMgrRef.current?.setActiveSlot(idx);
    setActiveSlot(idx);
  };

  const handleInputPrefChange = (pref: InputModePreference) => {
    setInputPref(pref);
    inputMgrRef.current?.setPreference(pref);
    if (inputMgrRef.current) {
      setInputMode(inputMgrRef.current.getEffectiveMode());
    }
  };

  const toggleMute = () => {
    const next = !muted;
    soundEngine.muted = next;
    setMuted(next);
  };

  if (!inGame) {
    return (
      <MainMenu
        initialName={playerName}
        initialSkin={playerSkin}
        detectedInput={inputMode}
        onStartGame={startGame}
      />
    );
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden touch-none bg-[#080c14]">
      {/* Fullscreen 2D World Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full cursor-crosshair" />

      {/* Connecting / Reconnecting Banner */}
      {!snapshot && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/90 text-white">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-amber-500 border-t-transparent" />
          <p className="mt-4 text-sm font-bold text-slate-200">
            {connStatus === 'disconnected'
              ? 'Соединение потеряно. Возврат или переподключение...'
              : 'Загрузка мира CMP...'}
          </p>
          {connStatus === 'disconnected' && (
            <button
              type="button"
              onClick={exitToMenu}
              className="mt-4 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950"
            >
              В главное меню
            </button>
          )}
        </div>
      )}

      {snapshot && (
        <>
          <HUD
            snapshot={snapshot}
            playMode={playMode}
            inputMode={inputMode}
            activeSlot={activeSlot}
            pingMs={pingMs}
            seed={clientRef.current?.worldSeed ?? 20261204}
            connStatus={connStatus}
            dbMode={dbMode}
            onSelectSlot={handleSelectSlot}
            onSwapOffhand={() => clientRef.current?.swapOffhand()}
            onInteract={() => clientRef.current?.triggerInteract()}
            onOpenInventory={() => setActiveModal('craft')}
            onOpenBuild={() => setActiveModal('build')}
            onOpenMap={() => setActiveModal('map')}
            onOpenClan={() => setActiveModal('clan')}
            onOpenSettings={() => setActiveModal('settings')}
          />

          {/* Mobile Touch Twin-Stick HUD (auto-activated on touch or manual override!) */}
          {inputMode === 'touch' && activeModal === null && (
            <TouchControls
              input={inputMgrRef.current!}
              hasElytra={Boolean(snapshot.self.equipment.elytra)}
              isFlying={snapshot.self.altitude > 0.05}
              onSpace={() => clientRef.current?.triggerSpace()}
              onInteract={() => clientRef.current?.triggerInteract()}
              onSwapOffhand={() => clientRef.current?.swapOffhand()}
            />
          )}

          {/* Real-Time Chat */}
          <ChatBox
            messages={chatMessages}
            hasClan={Boolean(snapshot.clan)}
            isTouch={inputMode === 'touch'}
            inputRef={chatInputRef}
            onSend={(ch, txt) => clientRef.current?.sendChat(ch, txt)}
          />

          {/* Crafting / Inventory / Equipment / Chest Modal */}
          {(activeModal === 'craft' || activeModal === 'build') && (
            <CraftingModal
              snapshot={snapshot}
              initialTab={activeModal === 'build' ? 'building' : 'craft'}
              onCraft={(id, mult) => clientRef.current?.craft(id, mult)}
              onSwapSlots={(from, to) => clientRef.current?.swapSlots(from, to)}
              onEquipSlot={(idx) => clientRef.current?.equipSlot(idx)}
              onUnequip={(k) => clientRef.current?.unequip(k)}
              onDropSlot={(idx) => clientRef.current?.dropSlot(idx)}
              onTransferChest={(fromChest, idx) => clientRef.current?.transferChest(fromChest, idx)}
              onClose={() => setActiveModal(null)}
            />
          )}

          {/* World Map Modal */}
          {activeModal === 'map' && (
            <WorldMapModal
              snapshot={snapshot}
              seed={clientRef.current?.worldSeed ?? 20261204}
              onClose={() => setActiveModal(null)}
            />
          )}

          {/* Clan & Base Access Modal */}
          {activeModal === 'clan' && (
            <ClanModal
              clan={snapshot.clan}
              onCreate={(n, t) => clientRef.current?.createClan(n, t)}
              onJoin={(c) => clientRef.current?.joinClan(c)}
              onLeave={() => clientRef.current?.leaveClan()}
              onClose={() => setActiveModal(null)}
            />
          )}

          {/* Settings / Input Mode / Pause Modal */}
          {activeModal === 'settings' && (
            <div
              data-ui-panel="true"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            >
              <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-white">Настройки CMP</h2>
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Input Mode Selection (Auto-Detect by default!) */}
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase text-slate-400">
                    Режим управления (по умолчанию Автоопределение)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'auto', label: '✨ Автоопределение' },
                        { id: 'keyboard', label: '⌨️ Клавиатура + Мышь' },
                        { id: 'gamepad', label: '🎮 Геймпад' },
                        { id: 'touch', label: '📱 Мобильное (Тач)' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleInputPrefChange(opt.id)}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                          inputPref === opt.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                            : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sound Toggle */}
                <button
                  type="button"
                  onClick={toggleMute}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm font-semibold text-slate-200 hover:border-slate-600"
                >
                  <span>Звуковые эффекты (PvP, Тотем, Взрывы)</span>
                  {muted ? (
                    <span className="flex items-center gap-1 text-rose-400">
                      <VolumeX className="h-4 w-4" /> Выкл
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-emerald-400">
                      <Volume2 className="h-4 w-4" /> Вкл
                    </span>
                  )}
                </button>

                {playMode === 'singleplayer' && (
                  <button
                    type="button"
                    onClick={() => {
                      clientRef.current?.resetSingleplayerSave(playerName || 'Выживший', playerSkin);
                      setActiveModal(null);
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-950/40 py-2.5 text-xs font-bold text-sky-300 hover:bg-sky-900/50"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Пересоздать одиночный мир с нуля
                  </button>
                )}

                <button
                  type="button"
                  onClick={exitToMenu}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 py-3 text-sm font-extrabold text-white hover:bg-rose-500"
                >
                  <LogOut className="h-4 w-4" />
                  Сохранить и выйти в Главное Меню
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
