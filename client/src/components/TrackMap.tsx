import { useEffect, useRef, useState } from 'react';
import { getTrack } from '@f1/shared';
import { useApp } from '../lib/store.js';
import { useRaceCars } from '../lib/raceView.js';

/**
 * Вид трассы сверху. Позиция болида — доля круга, которую превращаем в точку
 * на SVG-пути через getPointAtLength(): дёшево, точно и не требует физики.
 */
export function TrackMap({
  trackId,
  highlightDriverId,
  compact = false,
}: {
  trackId: string;
  highlightDriverId?: string;
  compact?: boolean;
}) {
  const track = getTrack(trackId);
  const pathRef = useRef<SVGPathElement | null>(null);
  const [length, setLength] = useState(0);
  const state = useApp((s) => s.state);
  const cars = useRaceCars();

  useEffect(() => {
    if (pathRef.current) setLength(pathRef.current.getTotalLength());
  }, [track.path]);

  const pointAt = (progress: number): { x: number; y: number } => {
    const path = pathRef.current;
    if (!path || !length) return { x: 0, y: 0 };
    const p = ((progress % 1) + 1) % 1;
    const point = path.getPointAtLength(p * length);
    return { x: point.x, y: point.y };
  };

  return (
    <svg
      viewBox="0 0 1000 600"
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <filter id="carGlow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Полотно трассы */}
      <path
        d={track.path}
        fill="none"
        stroke="#1c2030"
        strokeWidth={compact ? 22 : 30}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        ref={pathRef}
        d={track.path}
        fill="none"
        stroke="#2b3145"
        strokeWidth={compact ? 16 : 22}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* Осевая разметка */}
      <path
        d={track.path}
        fill="none"
        stroke="#3c445e"
        strokeWidth={1.5}
        strokeDasharray="10 16"
      />

      {/* Линия старт-финиша */}
      {length > 0 &&
        (() => {
          const p = pointAt(0);
          return (
            <rect
              x={p.x - 3}
              y={p.y - 18}
              width={6}
              height={36}
              fill="#e9ecf5"
              opacity={0.75}
              transform={`rotate(0 ${p.x} ${p.y})`}
            />
          );
        })()}

      {/* Болиды */}
      {length > 0 &&
        cars
          .filter((car) => car.status !== 'DNF')
          .map((car) => {
            const team = state?.teams.find((x) => x.id === car.teamId);
            const driver = state?.drivers.find((d) => d.id === car.driverId);
            const point = pointAt(car.progress);
            const highlighted = car.driverId === highlightDriverId;
            const inPit = car.status === 'PIT_LANE';
            return (
              <g
                key={car.driverId}
                transform={`translate(${point.x} ${point.y})`}
                opacity={inPit ? 0.4 : 1}
                style={{ transition: 'opacity 200ms' }}
              >
                <circle
                  r={highlighted ? 13 : compact ? 8 : 10}
                  fill={team?.color ?? '#888'}
                  stroke={highlighted ? '#fff' : 'rgba(0,0,0,0.5)'}
                  strokeWidth={highlighted ? 3 : 1.5}
                  filter={highlighted ? 'url(#carGlow)' : undefined}
                />
                {!compact && (
                  <text
                    x={0}
                    y={4}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={800}
                    fill="#08090d"
                  >
                    {driver?.number ?? ''}
                  </text>
                )}
              </g>
            );
          })}
    </svg>
  );
}
