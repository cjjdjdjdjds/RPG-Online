import React, { useEffect, useRef } from 'react';
import { Map as MapIcon, X } from 'lucide-react';
import { LAYER_MINES, TILE_SIZE, WORLD_SIZE } from '../../shared/constants';
import { WorldSnapshot } from '../../shared/types';
import { getBiomeAt } from '../../shared/worldGen';

interface WorldMapModalProps {
  snapshot: WorldSnapshot;
  seed: number;
  onClose: () => void;
}

export const WorldMapModal: React.FC<WorldMapModalProps> = ({ snapshot, seed, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 420;
    canvas.width = size;
    canvas.height = size;

    const step = 6;
    const colors: Record<string, string> = {
      meadow: '#235332',
      forest: '#173b24',
      quarry: '#4a433d',
      snow: '#cbd5e1',
      ashlands: '#2d1f2f',
      cavern: '#141824',
    };

    for (let px = 0; px < size; px += step) {
      for (let py = 0; py < size; py += step) {
        const wx = (px / size) * WORLD_SIZE;
        const wy = (py / size) * WORLD_SIZE;
        const b = getBiomeAt(wx, wy, snapshot.self.layer, seed);
        ctx.fillStyle = colors[b] || '#235332';
        ctx.fillRect(px, py, step, step);
      }
    }

    // Draw Landmarks
    for (const lm of snapshot.landmarks) {
      if (snapshot.self.layer === LAYER_MINES && lm.kind !== 'mine' && lm.kind !== 'shrine') {
        continue;
      }
      const mx = (lm.x / WORLD_SIZE) * size;
      const my = (lm.y / WORLD_SIZE) * size;

      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const icon =
        lm.kind === 'mine'
          ? '⛏️'
          : lm.kind === 'shrine'
          ? '💠'
          : lm.kind === 'sky_tower'
          ? '🌀'
          : lm.kind === 'bandit_base'
          ? '🏴‍☠️'
          : '🏛️';
      ctx.fillText(icon, mx, my);
    }

    // Draw Self Position
    const sx = (snapshot.self.x / WORLD_SIZE) * size;
    const sy = (snapshot.self.y / WORLD_SIZE) * size;
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }, [snapshot, seed]);

  const gx = Math.floor(snapshot.self.x / TILE_SIZE);
  const gy = Math.floor(snapshot.self.y / TILE_SIZE);

  return (
    <div
      data-ui-panel="true"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapIcon className="h-5 w-5 text-amber-400" />
            <h2 className="text-lg font-extrabold text-white">
              Карта Мира ({snapshot.self.layer === LAYER_MINES ? 'Подземные Шахты' : 'Поверхность'}) — Сектор ({gx}, {gy})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-3">
          <canvas
            ref={canvasRef}
            className="h-[310px] w-[310px] rounded-xl border-2 border-slate-700 shadow-inner sm:h-[380px] sm:w-[380px]"
          />
          <div className="flex flex-wrap justify-center gap-3 text-xs text-slate-300">
            <span>🟡 Вы</span>
            <span>💠 Алтарь Спавна</span>
            <span>⛏️ Входы в Шахты</span>
            <span>🌀 Шпили Элитр</span>
            <span>🏴‍☠️ Базы для Рейда</span>
            <span>🏛️ Дома игроков</span>
          </div>
        </div>
      </div>
    </div>
  );
};
