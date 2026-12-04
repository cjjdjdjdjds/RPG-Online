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

  const maxRadius = 42;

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
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden select-none" data-ui-panel="true">
      {/* Left Movement Stick */}
      <div
        className="pointer-events-auto absolute bottom-20 left-4 flex h-28 w-28 items-center justify-center rounded-full border border-stone-400/40 bg-stone-900/50"
        onTouchStart={handleLeftStart}
        onTouchMove={handleLeftMove}
        onTouchEnd={handleLeftEnd}
        onTouchCancel={handleLeftEnd}
      >
        <div
          className="h-12 w-12 rounded-full border border-stone-300/70 bg-stone-300/45"
          style={{ transform: `translate(${leftKnob.x}px, ${leftKnob.y}px)` }}
        />
      </div>

      {/* Right Aim & Attack Stick */}
      <div
        className="pointer-events-auto absolute bottom-20 right-5 flex h-28 w-28 items-center justify-center rounded-full border border-stone-400/45 bg-stone-900/50"
        onTouchStart={handleRightStart}
        onTouchMove={handleRightMove}
        onTouchEnd={handleRightEnd}
        onTouchCancel={handleRightEnd}
      >
        <div
          className="flex h-13 w-13 items-center justify-center rounded-full border border-stone-200/70 bg-[#8f4949]/85 p-3 text-base text-white"
          style={{ transform: `translate(${rightKnob.x}px, ${rightKnob.y}px)` }}
        >
          ⚔️
        </div>
      </div>

      {/* Clean Matte Action Buttons */}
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
        className={`pointer-events-auto absolute bottom-24 right-36 flex h-12 w-12 flex-col items-center justify-center rounded-full border text-stone-100 ${
          shieldActive
            ? 'border-stone-200 bg-[#4b6b8a]'
            : 'border-stone-500/60 bg-stone-900/75'
        }`}
      >
        <span className="text-sm leading-none">🛡️</span>
        <span className="text-[8px] font-bold">ЩИТ</span>
      </button>

      <button
        type="button"
        onTouchStart={(e) => {
          e.stopPropagation();
          onSpace();
        }}
        onClick={onSpace}
        className="pointer-events-auto absolute bottom-40 right-32 flex h-12 w-12 flex-col items-center justify-center rounded-full border border-stone-500/60 bg-stone-900/75 text-stone-100 active:scale-95"
      >
        <span className="text-sm leading-none">{hasElytra ? (isFlying ? '🎆' : '🪽') : '💨'}</span>
        <span className="text-[8px] font-bold">{hasElytra ? 'ПОЛЁТ' : 'РЫВОК'}</span>
      </button>

      <button
        type="button"
        onTouchStart={(e) => {
          e.stopPropagation();
          onInteract();
        }}
        onClick={onInteract}
        className="pointer-events-auto absolute bottom-52 right-18 right-20 flex h-11 w-11 flex-col items-center justify-center rounded-full border border-stone-500/60 bg-stone-900/75 text-stone-100 active:scale-95"
      >
        <span className="text-sm leading-none">✋</span>
        <span className="text-[8px] font-bold">ОТКР</span>
      </button>

      <button
        type="button"
        onTouchStart={(e) => {
          e.stopPropagation();
          onSwapOffhand();
        }}
        onClick={onSwapOffhand}
        className="pointer-events-auto absolute bottom-52 right-4 flex h-11 w-11 flex-col items-center justify-center rounded-full border border-stone-500/60 bg-stone-900/75 text-stone-100 active:scale-95"
      >
        <span className="text-sm leading-none">🗿</span>
        <span className="text-[8px] font-bold">РУКА</span>
      </button>
    </div>
  );
};
