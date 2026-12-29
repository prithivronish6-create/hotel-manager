import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Film,
  Pause,
  Play,
} from 'lucide-react';
import type { TableConfig } from '../types/hotel';
import { HotelWalkthrough3D } from './HotelWalkthrough3D';

interface CinematicHotelHeroProps {
  tables: TableConfig[];
  activeTableIds: string[];
  onOrderAtTable: (tableId: string) => void;
  compactHeightClass?: string;
}

interface FilmScene {
  id: string;
  alt: string;
  src: string;
  startSec: number;
  endSec: number;
  // Smooth continuous 3D camera path from start (0) -> end (1)
  from: { scale: number; x: number; y: number };
  to: { scale: number; x: number; y: number };
}

const TOTAL_VIDEO_SEC = 25;
const CROSSFADE_SEC = 1.45;

// Seamless connected 5-shot continuous video: Dusk Exterior -> Open Doors -> Dining Hall -> Sit & Scan QR -> Hot Feast Served
const FILM_SCENES: FilmScene[] = [
  {
    id: 'dusk',
    alt: 'Crown Hotel facade at dusk',
    src: '/assets/aistudio/Grand_Hotel_Facade_at_Dusk_e02cbc88.png',
    startSec: 0,
    endSec: 5,
    from: { scale: 1.04, x: 0, y: 1.0 },
    to: { scale: 1.24, x: 0, y: -1.8 },
  },
  {
    id: 'doors',
    alt: 'Crown Hotel marble entrance',
    src: '/src/assets/images/cinema_entrance_dolly_1798437124905.jpg',
    startSec: 5,
    endSec: 10,
    from: { scale: 1.02, x: 0, y: 1.6 },
    to: { scale: 1.26, x: 0, y: -1.2 },
  },
  {
    id: 'hall',
    alt: 'Crown Hotel dining hall',
    src: '/assets/aistudio/Elegant_Hotel_Dining_Room_with_Illuminated_Sign_76555e69.png',
    startSec: 10,
    endSec: 15,
    from: { scale: 1.12, x: -2.2, y: 0.4 },
    to: { scale: 1.2, x: 2.2, y: -1.0 },
  },
  {
    id: 'scan',
    alt: 'Guest seated at table scanning QR code',
    src: '/src/assets/images/cinema_guest_qr_table_1798437123204.jpg',
    startSec: 15,
    endSec: 20,
    from: { scale: 1.05, x: 1.8, y: 0.5 },
    to: { scale: 1.2, x: -1.5, y: -1.2 },
  },
  {
    id: 'served',
    alt: 'Fresh Tamil vegetarian dishes served on table',
    src: '/src/assets/images/cinema_tamil_feast_1798437124380.jpg',
    startSec: 20,
    endSec: 25,
    from: { scale: 1.04, x: -1.2, y: 0.8 },
    to: { scale: 1.18, x: 0.8, y: -1.4 },
  },
];

const BOKEH_MOTES = [
  { left: '14%', bottom: '18%', size: 8, delay: '0s', dur: '7.4s' },
  { left: '28%', bottom: '26%', size: 11, delay: '1.8s', dur: '8.8s' },
  { left: '44%', bottom: '14%', size: 7, delay: '3.1s', dur: '6.9s' },
  { left: '61%', bottom: '24%', size: 13, delay: '0.9s', dur: '9.2s' },
  { left: '76%', bottom: '20%', size: 9, delay: '2.4s', dur: '7.8s' },
  { left: '88%', bottom: '30%', size: 10, delay: '4.0s', dur: '8.4s' },
];

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export const CinematicHotelHero: React.FC<CinematicHotelHeroProps> = ({
  tables,
  activeTableIds,
  onOrderAtTable,
  compactHeightClass = 'h-[420px] sm:h-[500px] lg:h-full',
}) => {
  const [mode, setMode] = useState<'film' | '3d'>('film');
  const [playing, setPlaying] = useState(true);
  const [videoTime, setVideoTime] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, px: 0, py: 0 });

  const playingRef = useRef(true);
  const timeRef = useRef(0);
  const lastFrameRef = useRef<number>(0);

  useEffect(() => { playingRef.current = playing; }, [playing]);

  // Continuous 60fps real-video timeline driver
  useEffect(() => {
    if (mode !== 'film') return;
    let rafId = 0;
    lastFrameRef.current = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastFrameRef.current) / 1000, 0.1);
      lastFrameRef.current = now;
      if (playingRef.current) {
        timeRef.current = (timeRef.current + dt) % TOTAL_VIDEO_SEC;
        setVideoTime(timeRef.current);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [mode]);

  const handlePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
    setTilt({
      rx: -ny * 2.2,
      ry: nx * 2.8,
      px: -nx * 10,
      py: -ny * 7,
    });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0, px: 0, py: 0 });
  };

  if (mode === '3d') {
    return (
      <div className={`relative w-full ${compactHeightClass}`}>
        <HotelWalkthrough3D
          tables={tables}
          activeTableIds={activeTableIds}
          onOrderAtTable={onOrderAtTable}
          compactHeightClass="h-full"
        />
        <button
          type="button"
          onClick={() => setMode('film')}
          className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 rounded-lg bg-[#1D140F]/92 border border-[#D8B25C]/65 px-3 py-1.5 text-xs font-bold text-[#F5D57C] hover:bg-[#2E2017] cursor-pointer shadow-lg"
        >
          <Film className="w-3.5 h-3.5" />
          Back to Video
        </button>
      </div>
    );
  }

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`group relative w-full ${compactHeightClass} rounded-2xl overflow-hidden bg-[#120C08] border border-[#3E2D20] shadow-[0_24px_48px_-24px_rgba(24,14,8,0.6)]`}
      style={{ perspective: '1400px' }}
    >
      {/* Continuous 3D Depth Film Stage with Optical Zoom-Through Transitions */}
      <div
        className="absolute inset-0 transition-transform duration-300 ease-out"
        style={{
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.03)`,
          transformStyle: 'preserve-3d',
        }}
      >
        {FILM_SCENES.map((scene, idx) => {
          const duration = scene.endSec - scene.startSec;
          const localTime = videoTime - scene.startSec;
          const wrappedLoopStart =
            idx === 0 && videoTime > TOTAL_VIDEO_SEC - CROSSFADE_SEC
              ? videoTime - TOTAL_VIDEO_SEC
              : localTime;

          // Compute smooth opacity for continuous optical dissolve (including seamless loop 25s -> 0s!)
          let opacity = 0;
          let blurPx = 0;
          let pushBoost = 0;

          if (wrappedLoopStart >= -CROSSFADE_SEC && wrappedLoopStart <= duration + CROSSFADE_SEC) {
            if (wrappedLoopStart < 0) {
              // Fading IN smoothly before scene start
              const tIn = smoothstep((wrappedLoopStart + CROSSFADE_SEC) / CROSSFADE_SEC);
              opacity = tIn;
              blurPx = (1 - tIn) * 6;
            } else if (wrappedLoopStart <= duration) {
              opacity = 1;
            } else {
              // Fading OUT while pushing optically INTO the next room
              const tOut = smoothstep((wrappedLoopStart - duration) / CROSSFADE_SEC);
              opacity = 1 - tOut;
              blurPx = tOut * 7;
              pushBoost = tOut * 0.14;
            }
          }

          if (opacity <= 0.005) return null;

          const p = smoothstep(Math.max(0, Math.min(1, wrappedLoopStart / duration)));
          const scale = scene.from.scale + (scene.to.scale - scene.from.scale) * p + pushBoost;
          const tx = scene.from.x + (scene.to.x - scene.from.x) * p;
          const ty = scene.from.y + (scene.to.y - scene.from.y) * p;

          return (
            <div
              key={scene.id}
              className="absolute inset-0 will-change-transform"
              style={{
                opacity,
                filter: blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : 'none',
                zIndex: wrappedLoopStart >= 0 && wrappedLoopStart <= duration ? 2 : 1,
              }}
            >
              <img
                src={scene.src}
                alt={scene.alt}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover will-change-transform"
                style={{
                  transform: `translate3d(${(tx + tilt.px * 0.18).toFixed(2)}%, ${(ty + tilt.py * 0.18).toFixed(2)}%, 0) scale(${scale.toFixed(4)})`,
                }}
              />
            </div>
          );
        })}
      </div>

      {/* Subtle Warm Ambient Golden Light Motes */}
      <div className="pointer-events-none absolute inset-0 z-[4] overflow-hidden">
        {BOKEH_MOTES.map((m, i) => (
          <span
            key={i}
            className="cinema-bokeh absolute rounded-full bg-[#FCE29B]/55 blur-[2px]"
            style={{
              left: m.left,
              bottom: m.bottom,
              width: `${m.size}px`,
              height: `${m.size}px`,
              animationDelay: m.delay,
              animationDuration: m.dur,
            }}
          />
        ))}
      </div>

      {/* Pure Unobstructed Full-Bleed Video — Minimal Hover-Only Controls */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-300">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className="w-8 h-8 rounded-full bg-black/50 text-[#FAF3E3] flex items-center justify-center hover:bg-black/75 cursor-pointer"
          aria-label={playing ? 'Pause' : 'Play'}
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => setMode('3d')}
          className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2.5 h-8 text-[11px] font-semibold text-[#FAF3E3] hover:bg-black/75 cursor-pointer"
        >
          <Box className="w-3 h-3" />
          3D
        </button>
      </div>
    </div>
  );
};
