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

    const size = 320;
    canvas.width = size;
    canvas.height = size;

    const step = 5;
    const colors: Record<string, string> = {
      meadow: '#4a7342',
      forest: '#375933',
      quarry: '#6d665d',
      snow: '#d6dde3',
      ashlands: '#433d3f',
      cavern: '#2b2a29',
    };

    for (let px = 0; px < size; px += step) {
      for (let py = 0; py < size; py += step) {
        const wx = (px / size) * WORLD_SIZE;
        const wy = (py / size) * WORLD_SIZE;
        const b = getBiomeAt(wx, wy, snapshot.self.layer, seed);
        ctx.fillStyle = colors[b] || '#4a7342';
        ctx.fillRect(px, py, step, step);
      }
    }

    for (const lm of snapshot.landmarks) {
      if (snapshot.self.layer === LAYER_MINES && lm.kind !== 'mine' && lm.kind !== 'shrine') {
        continue;
      }
      const mx = (lm.x / WORLD_SIZE) * size;
      const my = (lm.y / WORLD_SIZE) * size;

      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const icon =
        lm.kind === 'mine'
          ? '⛏️'
          : lm.kind === 'shrine'
          ? '🏛️'
          : lm.kind === 'sky_tower'
          ? '🪽'
          : lm.kind === 'bandit_base'
          ? '🏴‍☠️'
          : '🏠';
      ctx.fillText(icon, mx, my);
    }

    const sx = (snapshot.self.x / WORLD_SIZE) * size;
    const sy = (snapshot.self.y / WORLD_SIZE) * size;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }, [snapshot, seed]);

  const gx = Math.floor(snapshot.self.x / TILE_SIZE);
  const gy = Math.floor(snapshot.self.y / TILE_SIZE);

  return (
    <div
      data-ui-panel="true"
      className="fixed inset-0 z-40 flex items-center justify-center overflow-hidden bg-black/65 p-3"
    >
      <div className="flex flex-col items-center overflow-hidden rounded-xl border border-[#424852] bg-[#22262c] p-3.5 text-stone-100 shadow-2xl">
        <div className="mb-2.5 flex w-full items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <MapIcon className="h-4 w-4 text-stone-300" />
            <h2 className="text-sm font-bold">
              Карта ({snapshot.self.layer === LAYER_MINES ? 'Шахты' : 'Поверхность'}) — {gx}, {gy}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#2b3038] p-1 text-stone-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <canvas
          ref={canvasRef}
          className="h-[min(56dvh,74vw)] w-[min(56dvh,74vw)] max-h-[300px] max-w-[300px] rounded-lg border border-[#3d434d]"
        />

        <div className="mt-2.5 flex flex-wrap justify-center gap-2.5 text-[11px] text-stone-300">
          <span>⚪ Вы</span>
          <span>⛏️ Шахта</span>
          <span>🪽 Трамплин</span>
          <span>🏴‍☠️ Форт для рейда</span>
          <span>🏠 Дома</span>
        </div>
      </div>
    </div>
  );
};
