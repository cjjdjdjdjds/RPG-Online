import React, { useRef, useState } from 'react';
import { InputManager } from '../engine/inputManager';

interface TouchControlsProps {
  input: InputManager;
  hasElytra: boolean;
  isFlying: boolean;
  onSpace: () => void;
  onInteract: () => void;
  onSwapOffhand: () => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  input,
  hasElytra,
  isFlying,
  onSpace,
  onInteract,
  onSwapOffhand,
}) => {
  const leftTouchId = useRef<number | null>(null);
  const leftOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [leftKnob, setLeftKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const rightTouchId = useRef<number | null>(null);
  const rightOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [rightKnob, setRightKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [shieldActive, setShieldActive] = useState(false);

  const maxRadius = 46;

  const handleLeftStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const t = e.changedTouches[0];
    if (!t) return;
    const rect = e.currentTarget.getBoundingClientRect();
    leftTouchId.current = t.identifier;
    leftOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateLeft(t.clientX, t.clientY);
  };

  const handleLeftMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === leftTouchId.current) {
        updateLeft(t.clientX, t.clientY);
      }
    }
  };

  const handleLeftEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === leftTouchId.current) {
        leftTouchId.current = null;
        input.touchMoveX = 0;
        input.touchMoveY = 0;
        setLeftKnob({ x: 0, y: 0 });
      }
    }
  };

  const updateLeft = (cx: number, cy: number) => {
    const dx = cx - leftOrigin.current.x;
    const dy = cy - leftOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    setLeftKnob({ x: kx, y: ky });
    input.touchMoveX = kx / maxRadius;
    input.touchMoveY = ky / maxRadius;
  };

  const handleRightStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const t = e.changedTouches[0];
    if (!t) return;
    const rect = e.currentTarget.getBoundingClientRect();
    rightTouchId.current = t.identifier;
    rightOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    input.touchAttackHeld = true;
    updateRight(t.clientX, t.clientY);
  };

  const handleRightMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === rightTouchId.current) {
        updateRight(t.clientX, t.clientY);
      }
    }
  };

  const handleRightEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === rightTouchId.current) {
        rightTouchId.current = null;
        input.touchAttackHeld = false;
        input.touchAimActive = false;
        setRightKnob({ x: 0, y: 0 });
      }
    }
  };

  const updateRight = (cx: number, cy: number) => {
    const dx = cx - rightOrigin.current.x;
    const dy = cy - rightOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    setRightKnob({ x: kx, y: ky });
    if (dist > 8) {
      input.touchAimActive = true;
      input.touchAimAngle = ang;
    }
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none" data-ui-panel="true">
      {/* Left Movement Joystick */}
      <div
        className="pointer-events-auto absolute bottom-24 left-5 flex h-32 w-32 items-center justify-center rounded-full border-2 border-slate-400/35 bg-slate-900/45 backdrop-blur-sm"
        onTouchStart={handleLeftStart}
        onTouchMove={handleLeftMove}
        onTouchEnd={handleLeftEnd}
        onTouchCancel={handleLeftEnd}
      >
        <div
          className="h-14 w-14 rounded-full border border-amber-300/70 bg-amber-500/70 shadow-lg"
          style={{ transform: `translate(${leftKnob.x}px, ${leftKnob.y}px)` }}
        />
        <span className="pointer-events-none absolute -top-5 text-[10px] font-bold uppercase tracking-wider text-slate-300/80">
          Движение
        </span>
      </div>

      {/* Right Aim & Attack Twin-Stick */}
      <div
        className="pointer-events-auto absolute bottom-24 right-6 flex h-32 w-32 items-center justify-center rounded-full border-2 border-rose-400/45 bg-slate-900/45 backdrop-blur-sm"
        onTouchStart={handleRightStart}
        onTouchMove={handleRightMove}
        onTouchEnd={handleRightEnd}
        onTouchCancel={handleRightEnd}
      >
        <div
          className="flex h-16 w-16 items-center justify-center rounded-full border border-rose-200/80 bg-rose-600/80 text-xl shadow-lg"
          style={{ transform: `translate(${rightKnob.x}px, ${rightKnob.y}px)` }}
        >
          ⚔️
        </div>
        <span className="pointer-events-none absolute -top-5 text-[10px] font-bold uppercase tracking-wider text-rose-200/90">
          Удар / Прицел
        </span>
      </div>

      {/* Surrounding Action Buttons (Shield, Elytra/Dash, Interact, Swap Offhand) */}
      <button
        type="button"
        onTouchStart={(e) => {
          e.stopPropagation();
          setShieldActive(true);
          input.touchShieldHeld = true;
        }}
        onTouchEnd={(e) => {
          e.stopPropagation();
          setShieldActive(false);
          input.touchShieldHeld = false;
        }}
        onClick={() => {
          const next = !shieldActive;
          setShieldActive(next);
          input.touchShieldHeld = next;
        }}
        className={`pointer-events-auto absolute bottom-28 right-44 flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 shadow-lg transition ${
          shieldActive
            ? 'border-sky-300 bg-sky-500/80 text-white'
            : 'border-slate-500/50 bg-slate-900/70 text-slate-100'
        }`}
      >
        <span className="text-lg leading-none">🛡️</span>
        <span className="text-[9px] font-bold">ЩИТ</span>
      </button>

      <button
        type="button"
        onTouchStart={(e) => {
          e.stopPropagation();
          onSpace();
        }}
        onClick={onSpace}
        className="pointer-events-auto absolute bottom-44 right-36 flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-cyan-400/60 bg-cyan-950/80 text-cyan-100 shadow-lg active:scale-95"
      >
        <span className="text-lg leading-none">{hasElytra ? (isFlying ? '🎆' : '🪽') : '💨'}</span>
        <span className="text-[9px] font-bold">{hasElytra ? (isFlying ? 'БУСТ' : 'ВЗЛЁТ') : 'РЫВОК'}</span>
      </button>

      <button
        type="button"
        onTouchStart={(e) => {
          e.stopPropagation();
          onInteract();
        }}
        onClick={onInteract}
        className="pointer-events-auto absolute bottom-60 right-20 flex h-13 w-13 flex-col items-center justify-center rounded-full border-2 border-amber-400/60 bg-amber-950/80 px-3 py-2 text-amber-100 shadow-lg active:scale-95"
      >
        <span className="text-base leading-none">✋</span>
        <span className="text-[9px] font-bold">ОТКР</span>
      </button>

      <button
        type="button"
        onTouchStart={(e) => {
          e.stopPropagation();
          onSwapOffhand();
        }}
        onClick={onSwapOffhand}
        className="pointer-events-auto absolute bottom-60 right-4 flex h-13 w-13 flex-col items-center justify-center rounded-full border-2 border-yellow-400/60 bg-slate-900/80 px-3 py-2 text-yellow-200 shadow-lg active:scale-95"
      >
        <span className="text-base leading-none">🗿</span>
        <span className="text-[9px] font-bold">РУКА</span>
      </button>
    </div>
  );
};
