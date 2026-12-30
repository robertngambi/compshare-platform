import React from 'react';

export const SCH_COLORS = {
  sheetBg: '#fdfcf5',
  gridMinor: '#ecebe2',
  gridMajor: '#dcdac9',
  wireBlue: '#0000a8',
  symbolBlue: '#0000a8',
  bodyFill: '#fff9b5',
  pinMaroon: '#7f1d1d',
  labelText: '#0f172a',
  valueText: '#1e3a8a',
  pinName: '#3b0a0a',
};

export interface WirePathProps {
  points: Array<[number, number]>;
  color?: string;
  width?: number;
}

export const WirePath: React.FC<WirePathProps> = ({
  points,
  color = SCH_COLORS.wireBlue,
  width = 1.45,
}) => {
  if (points.length < 2) return null;
  const d = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="square"
      strokeLinejoin="miter"
    />
  );
};

export const JunctionDot: React.FC<{ x: number; y: number; color?: string }> = ({
  x,
  y,
  color = SCH_COLORS.wireBlue,
}) => <circle cx={x} cy={y} r={2.8} fill={color} />;

export const NoConnectMark: React.FC<{ x: number; y: number }> = ({ x, y }) => {
  const s = 3.6;
  return (
    <g stroke={SCH_COLORS.pinMaroon} strokeWidth={1.35} strokeLinecap="round">
      <line x1={x - s} y1={y - s} x2={x + s} y2={y + s} />
      <line x1={x - s} y1={y + s} x2={x + s} y2={y - s} />
    </g>
  );
};

export const GndSymbol: React.FC<{
  x: number;
  y: number;
  label?: string;
  stemLen?: number;
}> = ({ x, y, label = 'GND', stemLen = 10 }) => {
  const barY = y + stemLen;
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={barY} stroke={SCH_COLORS.pinMaroon} strokeWidth={1.5} />
      <line x1={x - 9} y1={barY} x2={x + 9} y2={barY} stroke={SCH_COLORS.pinMaroon} strokeWidth={1.6} />
      <line x1={x - 5.5} y1={barY + 3.8} x2={x + 5.5} y2={barY + 3.8} stroke={SCH_COLORS.pinMaroon} strokeWidth={1.45} />
      <line x1={x - 2.2} y1={barY + 7.4} x2={x + 2.2} y2={barY + 7.4} stroke={SCH_COLORS.pinMaroon} strokeWidth={1.4} />
      {label && (
        <text
          x={x}
          y={barY + 17}
          fontSize="9"
          fontFamily="serif"
          fontWeight="bold"
          fill={SCH_COLORS.pinMaroon}
          textAnchor="middle"
        >
          {label}
        </text>
      )}
    </g>
  );
};

export const PowerPortSymbol: React.FC<{
  x: number;
  y: number;
  label: string;
  dir?: 'left' | 'right' | 'up';
}> = ({ x, y, label, dir = 'up' }) => {
  if (dir === 'left') {
    return (
      <g>
        <line x1={x} y1={y} x2={x - 10} y2={y} stroke={SCH_COLORS.pinMaroon} strokeWidth={1.5} />
        <line x1={x - 10} y1={y - 6.5} x2={x - 10} y2={y + 6.5} stroke={SCH_COLORS.pinMaroon} strokeWidth={1.8} />
        <text
          x={x - 14}
          y={y + 3}
          fontSize="9"
          fontFamily="serif"
          fontWeight="bold"
          fill={SCH_COLORS.pinMaroon}
          textAnchor="end"
        >
          {label}
        </text>
      </g>
    );
  }
  if (dir === 'right') {
    return (
      <g>
        <line x1={x} y1={y} x2={x + 10} y2={y} stroke={SCH_COLORS.pinMaroon} strokeWidth={1.5} />
        <line x1={x + 10} y1={y - 6.5} x2={x + 10} y2={y + 6.5} stroke={SCH_COLORS.pinMaroon} strokeWidth={1.8} />
        <text
          x={x + 14}
          y={y + 3}
          fontSize="9"
          fontFamily="serif"
          fontWeight="bold"
          fill={SCH_COLORS.pinMaroon}
          textAnchor="start"
        >
          {label}
        </text>
      </g>
    );
  }
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={y - 10} stroke={SCH_COLORS.pinMaroon} strokeWidth={1.5} />
      <line x1={x - 7} y1={y - 10} x2={x + 7} y2={y - 10} stroke={SCH_COLORS.pinMaroon} strokeWidth={1.8} />
      <text
        x={x}
        y={y - 14}
        fontSize="9"
        fontFamily="serif"
        fontWeight="bold"
        fill={SCH_COLORS.pinMaroon}
        textAnchor="middle"
      >
        {label}
      </text>
    </g>
  );
};

export const NetLabel: React.FC<{
  x: number;
  y: number;
  label: string;
  align?: 'start' | 'end';
}> = ({ x, y, label, align = 'start' }) => (
  <text
    x={align === 'start' ? x + 3 : x - 3}
    y={y - 3}
    fontSize="8.5"
    fontFamily="serif"
    fontWeight="bold"
    fill={SCH_COLORS.pinMaroon}
    textAnchor={align}
  >
    {label}
  </text>
);

/**
 * IEEE/IEC Rectangular Resistor Symbol centered at (cx, cy).
 * Span between terminals = 48px (x/y +/- 24 from center).
 */
export const ResistorSymbol: React.FC<{
  cx: number;
  cy: number;
  orientation?: 'h' | 'v';
  refDes: string;
  value: string;
}> = ({ cx, cy, orientation = 'h', refDes, value }) => {
  if (orientation === 'v') {
    return (
      <g>
        <line x1={cx} y1={cy - 24} x2={cx} y2={cy - 12} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
        <line x1={cx} y1={cy + 12} x2={cx} y2={cy + 24} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
        <rect
          x={cx - 4.5}
          y={cy - 12}
          width={9}
          height={24}
          fill={SCH_COLORS.sheetBg}
          stroke={SCH_COLORS.symbolBlue}
          strokeWidth={1.55}
        />
        <text x={cx + 8} y={cy - 2} fontSize="8.5" fontFamily="serif" fontWeight="bold" fill={SCH_COLORS.valueText}>
          {refDes}
        </text>
        <text x={cx + 8} y={cy + 8} fontSize="8" fontFamily="serif" fill={SCH_COLORS.pinName}>
          {value}
        </text>
      </g>
    );
  }
  return (
    <g>
      <line x1={cx - 24} y1={cy} x2={cx - 12} y2={cy} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
      <line x1={cx + 12} y1={cy} x2={cx + 24} y2={cy} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
      <rect
        x={cx - 12}
        y={cy - 4.5}
        width={24}
        height={9}
        fill={SCH_COLORS.sheetBg}
        stroke={SCH_COLORS.symbolBlue}
        strokeWidth={1.55}
      />
      <text
        x={cx}
        y={cy - 8}
        fontSize="8.5"
        fontFamily="serif"
        fontWeight="bold"
        fill={SCH_COLORS.valueText}
        textAnchor="middle"
      >
        {refDes}
      </text>
      <text
        x={cx}
        y={cy + 14}
        fontSize="8"
        fontFamily="serif"
        fill={SCH_COLORS.pinName}
        textAnchor="middle"
      >
        {value}
      </text>
    </g>
  );
};

/**
 * Parallel-Plate Capacitor Symbol centered at (cx, cy).
 * Span between terminals = 36px (x/y +/- 18 from center).
 */
export const CapacitorSymbol: React.FC<{
  cx: number;
  cy: number;
  orientation?: 'h' | 'v';
  polarized?: boolean;
  refDes: string;
  value: string;
}> = ({ cx, cy, orientation = 'v', polarized = false, refDes, value }) => {
  if (orientation === 'h') {
    return (
      <g>
        <line x1={cx - 18} y1={cy} x2={cx - 3} y2={cy} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
        <line x1={cx + 3} y1={cy} x2={cx + 18} y2={cy} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
        <line x1={cx - 3} y1={cy - 8.5} x2={cx - 3} y2={cy + 8.5} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.85} />
        {polarized ? (
          <>
            <path
              d={`M ${cx + 4.5} ${cy - 8.5} Q ${cx + 1.2} ${cy} ${cx + 4.5} ${cy + 8.5}`}
              fill="none"
              stroke={SCH_COLORS.symbolBlue}
              strokeWidth={1.85}
            />
            <text x={cx - 10} y={cy - 6} fontSize="8" fontWeight="bold" fill={SCH_COLORS.pinMaroon}>+</text>
          </>
        ) : (
          <line x1={cx + 3} y1={cy - 8.5} x2={cx + 3} y2={cy + 8.5} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.85} />
        )}
        <text x={cx} y={cy - 12} fontSize="8.5" fontFamily="serif" fontWeight="bold" fill={SCH_COLORS.valueText} textAnchor="middle">
          {refDes}
        </text>
        <text x={cx} y={cy + 17} fontSize="8" fontFamily="serif" fill={SCH_COLORS.pinName} textAnchor="middle">
          {value}
        </text>
      </g>
    );
  }
  return (
    <g>
      <line x1={cx} y1={cy - 18} x2={cx} y2={cy - 3} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
      <line x1={cx} y1={cy + 3} x2={cx} y2={cy + 18} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
      <line x1={cx - 8.5} y1={cy - 3} x2={cx + 8.5} y2={cy - 3} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.85} />
      {polarized ? (
        <>
          <path
            d={`M ${cx - 8.5} ${cy + 4.5} Q ${cx} ${cy + 1.2} ${cx + 8.5} ${cy + 4.5}`}
            fill="none"
            stroke={SCH_COLORS.symbolBlue}
            strokeWidth={1.85}
          />
          <text x={cx - 12} y={cy - 6} fontSize="8" fontWeight="bold" fill={SCH_COLORS.pinMaroon}>+</text>
        </>
      ) : (
        <line x1={cx - 8.5} y1={cy + 3} x2={cx + 8.5} y2={cy + 3} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.85} />
      )}
      <text x={cx + 12} y={cy - 1} fontSize="8.5" fontFamily="serif" fontWeight="bold" fill={SCH_COLORS.valueText}>
        {refDes}
      </text>
      <text x={cx + 12} y={cy + 9} fontSize="8" fontFamily="serif" fill={SCH_COLORS.pinName}>
        {value}
      </text>
    </g>
  );
};

/**
 * Multi-coil Inductor Symbol centered at (cx, cy).
 * Span between terminals = 56px (x +/- 28 for 'h', y +/- 28 for 'v').
 */
export const InductorSymbol: React.FC<{
  cx: number;
  cy: number;
  orientation?: 'h' | 'v';
  shieldedCore?: boolean;
  refDes: string;
  value: string;
}> = ({ cx, cy, orientation = 'h', shieldedCore = true, refDes, value }) => {
  if (orientation === 'v') {
    const startY = cy - 16;
    const coils = [0, 1, 2, 3].map(
      i => `M ${cx} ${startY + i * 8} A 4 4 0 0 1 ${cx} ${startY + (i + 1) * 8}`
    );
    return (
      <g>
        <line x1={cx} y1={cy - 28} x2={cx} y2={cy - 16} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
        <line x1={cx} y1={cy + 16} x2={cx} y2={cy + 28} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
        <path d={coils.join(' ')} fill="none" stroke={SCH_COLORS.symbolBlue} strokeWidth={1.65} />
        {shieldedCore && (
          <>
            <line x1={cx - 3.5} y1={cy - 15} x2={cx - 3.5} y2={cy + 15} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.1} />
            <line x1={cx - 6} y1={cy - 15} x2={cx - 6} y2={cy + 15} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.1} />
          </>
        )}
        <text x={cx + 9} y={cy - 2} fontSize="8.5" fontFamily="serif" fontWeight="bold" fill={SCH_COLORS.valueText}>
          {refDes}
        </text>
        <text x={cx + 9} y={cy + 8} fontSize="8" fontFamily="serif" fill={SCH_COLORS.pinName}>
          {value}
        </text>
      </g>
    );
  }
  const startX = cx - 16;
  const coils = [0, 1, 2, 3].map(
    i => `M ${startX + i * 8} ${cy} A 4 4 0 0 1 ${startX + (i + 1) * 8} ${cy}`
  );
  return (
    <g>
      <line x1={cx - 28} y1={cy} x2={cx - 16} y2={cy} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
      <line x1={cx + 16} y1={cy} x2={cx + 28} y2={cy} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
      <path d={coils.join(' ')} fill="none" stroke={SCH_COLORS.symbolBlue} strokeWidth={1.65} />
      {shieldedCore && (
        <>
          <line x1={cx - 15} y1={cy - 7} x2={cx + 15} y2={cy - 7} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.1} />
          <line x1={cx - 15} y1={cy - 9.5} x2={cx + 15} y2={cy - 9.5} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.1} />
        </>
      )}
      <text x={cx} y={cy - 13} fontSize="8.5" fontFamily="serif" fontWeight="bold" fill={SCH_COLORS.valueText} textAnchor="middle">
        {refDes}
      </text>
      <text x={cx} y={cy + 12} fontSize="8" fontFamily="serif" fill={SCH_COLORS.pinName} textAnchor="middle">
        {value}
      </text>
    </g>
  );
};

/**
 * Diode / Schottky / LED Symbol centered at (cx, cy).
 * Span between terminals = 36px (+/- 18). Anode on left/top, Cathode on right/bottom.
 */
export const DiodeSymbol: React.FC<{
  cx: number;
  cy: number;
  orientation?: 'h' | 'v';
  kind?: 'diode' | 'zener' | 'schottky' | 'led';
  refDes: string;
  value: string;
}> = ({ cx, cy, orientation = 'h', kind = 'diode', refDes, value }) => {
  if (orientation === 'v') {
    return (
      <g>
        <line x1={cx} y1={cy - 18} x2={cx} y2={cy - 6} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
        <line x1={cx} y1={cy + 6} x2={cx} y2={cy + 18} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
        <polygon
          points={`${cx - 6.5},${cy - 6} ${cx + 6.5},${cy - 6} ${cx},${cy + 6}`}
          fill={SCH_COLORS.bodyFill}
          stroke={SCH_COLORS.symbolBlue}
          strokeWidth={1.5}
        />
        <line x1={cx - 7} y1={cy + 6} x2={cx + 7} y2={cy + 6} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.8} />
        {kind === 'zener' && (
          <>
            <line x1={cx - 7} y1={cy + 6} x2={cx - 9} y2={cy + 3.5} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.35} />
            <line x1={cx + 7} y1={cy + 6} x2={cx + 9} y2={cy + 8.5} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.35} />
          </>
        )}
        {kind === 'schottky' && (
          <>
            <path d={`M ${cx - 7} ${cy + 6} L ${cx - 7} ${cy + 3} L ${cx - 9} ${cy + 3}`} fill="none" stroke={SCH_COLORS.symbolBlue} strokeWidth={1.2} />
            <path d={`M ${cx + 7} ${cy + 6} L ${cx + 7} ${cy + 9} L ${cx + 9} ${cy + 9}`} fill="none" stroke={SCH_COLORS.symbolBlue} strokeWidth={1.2} />
          </>
        )}
        {kind === 'led' && (
          <g stroke={SCH_COLORS.pinMaroon} strokeWidth={1.1} fill="none">
            <line x1={cx + 7} y1={cy - 2} x2={cx + 13} y2={cy - 6} />
            <polyline points={`${cx + 10.5},${cy - 6.5} ${cx + 13},${cy - 6} ${cx + 12},${cy - 3.5}`} />
            <line x1={cx + 8} y1={cy + 3} x2={cx + 14} y2={cy - 1} />
            <polyline points={`${cx + 11.5},${cy - 1.5} ${cx + 14},${cy - 1} ${cx + 13},${cy + 1.5}`} />
          </g>
        )}
        <text x={cx + 11} y={cy - 2} fontSize="8.5" fontFamily="serif" fontWeight="bold" fill={SCH_COLORS.valueText}>
          {refDes}
        </text>
        <text x={cx + 11} y={cy + 8} fontSize="7.8" fontFamily="serif" fill={SCH_COLORS.pinName}>
          {value}
        </text>
      </g>
    );
  }
  return (
    <g>
      <line x1={cx - 18} y1={cy} x2={cx - 6} y2={cy} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
      <line x1={cx + 6} y1={cy} x2={cx + 18} y2={cy} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
      <polygon
        points={`${cx - 6},${cy - 6.5} ${cx - 6},${cy + 6.5} ${cx + 6},${cy}`}
        fill={SCH_COLORS.bodyFill}
        stroke={SCH_COLORS.symbolBlue}
        strokeWidth={1.5}
      />
      <line x1={cx + 6} y1={cy - 7} x2={cx + 6} y2={cy + 7} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.8} />
      {kind === 'zener' && (
        <>
          <line x1={cx + 6} y1={cy - 7} x2={cx + 3.5} y2={cy - 9} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.35} />
          <line x1={cx + 6} y1={cy + 7} x2={cx + 8.5} y2={cy + 9} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.35} />
        </>
      )}
      {kind === 'schottky' && (
        <>
          <path d={`M ${cx + 6} ${cy - 7} L ${cx + 9} ${cy - 7} L ${cx + 9} ${cy - 4.5}`} fill="none" stroke={SCH_COLORS.symbolBlue} strokeWidth={1.2} />
          <path d={`M ${cx + 6} ${cy + 7} L ${cx + 3} ${cy + 7} L ${cx + 3} ${cy + 4.5}`} fill="none" stroke={SCH_COLORS.symbolBlue} strokeWidth={1.2} />
        </>
      )}
      {kind === 'led' && (
        <g stroke={SCH_COLORS.pinMaroon} strokeWidth={1.1} fill="none">
          <line x1={cx - 2} y1={cy - 9} x2={cx + 3} y2={cy - 14} />
          <polyline points={`${cx + 0.5},${cy - 14} ${cx + 3},${cy - 14} ${cx + 3},${cy - 11.5}`} />
          <line x1={cx + 3} y1={cy - 7} x2={cx + 8} y2={cy - 12} />
          <polyline points={`${cx + 5.5},${cy - 12} ${cx + 8},${cy - 12} ${cx + 8},${cy - 9.5}`} />
        </g>
      )}
      <text x={cx} y={cy - 11} fontSize="8.5" fontFamily="serif" fontWeight="bold" fill={SCH_COLORS.valueText} textAnchor="middle">
        {refDes}
      </text>
      <text x={cx} y={cy + 16} fontSize="7.8" fontFamily="serif" fill={SCH_COLORS.pinName} textAnchor="middle">
        {value}
      </text>
    </g>
  );
};

/**
 * Discrete BJT (NPN/PNP) or N-MOSFET Symbol centered at (cx, cy).
 * Gate/Base enters from left at (cx - 20, cy).
 * Collector/Drain leaves up at (cx + 8, cy - 22).
 * Emitter/Source leaves down at (cx + 8, cy + 22).
 */
export const TransistorSymbol: React.FC<{
  cx: number;
  cy: number;
  kind?: 'npn' | 'pnp' | 'nmos' | 'pmos';
  refDes: string;
  value: string;
}> = ({ cx, cy, kind = 'npn', refDes, value }) => {
  const isMos = kind === 'nmos' || kind === 'pmos';
  const isPnp = kind === 'pnp';
  const isPmos = kind === 'pmos';
  return (
    <g>
      {!isMos && (
        <circle
          cx={cx + 2}
          cy={cy}
          r={15}
          fill="none"
          stroke="#64748b"
          strokeWidth={1.1}
          strokeDasharray="3 2"
        />
      )}
      {isMos ? (
        <>
          {/* Gate */}
          <line x1={cx - 20} y1={cy + 6} x2={cx - 6} y2={cy + 6} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
          <line x1={cx - 6} y1={cy - 8} x2={cx - 6} y2={cy + 8} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.7} />
          {/* Segmented channel */}
          <line x1={cx - 2} y1={cy - 9} x2={cx - 2} y2={cy - 4} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.85} />
          <line x1={cx - 2} y1={cy - 2} x2={cx - 2} y2={cy + 2} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.85} />
          <line x1={cx - 2} y1={cy + 4} x2={cx - 2} y2={cy + 9} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.85} />
          {/* Drain & Source */}
          <polyline points={`${cx - 2},${cy - 6.5} ${cx + 8},${cy - 6.5} ${cx + 8},${cy - 22}`} fill="none" stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
          <polyline points={`${cx - 2},${cy + 6.5} ${cx + 8},${cy + 6.5} ${cx + 8},${cy + 22}`} fill="none" stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
          <polyline points={`${cx - 2},${cy} ${cx + 8},${cy} ${cx + 8},${cy + 6.5}`} fill="none" stroke={SCH_COLORS.wireBlue} strokeWidth={1.2} />
          {isPmos ? (
            <polygon points={`${cx + 7.5},${cy} ${cx + 2.5},${cy - 2.6} ${cx + 2.5},${cy + 2.6}`} fill={SCH_COLORS.symbolBlue} />
          ) : (
            <polygon points={`${cx - 1},${cy} ${cx + 3.5},${cy - 2.6} ${cx + 3.5},${cy + 2.6}`} fill={SCH_COLORS.symbolBlue} />
          )}
          {/* Body diode */}
          <polyline points={`${cx + 8},${cy - 6.5} ${cx + 14},${cy - 6.5} ${cx + 14},${cy + 6.5} ${cx + 8},${cy + 6.5}`} fill="none" stroke={SCH_COLORS.symbolBlue} strokeWidth={1.1} />
          {isPmos ? (
            <>
              <polygon points={`${cx + 11.4},${cy - 2} ${cx + 16.6},${cy - 2} ${cx + 14},${cy + 2.5}`} fill={SCH_COLORS.symbolBlue} />
              <line x1={cx + 11.2} y1={cy + 2.5} x2={cx + 16.8} y2={cy + 2.5} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.1} />
            </>
          ) : (
            <>
              <polygon points={`${cx + 11.4},${cy + 2} ${cx + 16.6},${cy + 2} ${cx + 14},${cy - 2.5}`} fill={SCH_COLORS.symbolBlue} />
              <line x1={cx + 11.2} y1={cy - 2.5} x2={cx + 16.8} y2={cy - 2.5} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.1} />
            </>
          )}
        </>
      ) : (
        <>
          {/* Base */}
          <line x1={cx - 20} y1={cy} x2={cx - 5.5} y2={cy} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
          <rect x={cx - 5.5} y={cy - 8.5} width={3.2} height={17} fill="#d96b27" stroke="#334155" strokeWidth={0.9} />
          {/* Collector */}
          <polyline
            points={`${cx - 2.3},${cy - 4} ${cx + 8},${cy - 11} ${cx + 8},${cy - 22}`}
            fill="none"
            stroke={SCH_COLORS.wireBlue}
            strokeWidth={1.45}
          />
          {/* Emitter + Arrow */}
          <polyline
            points={`${cx - 2.3},${cy + 4} ${cx + 8},${cy + 11} ${cx + 8},${cy + 22}`}
            fill="none"
            stroke={SCH_COLORS.wireBlue}
            strokeWidth={1.45}
          />
          {isPnp ? (
            <polygon
              points={`${cx - 2},${cy + 4.3} ${cx + 3.4},${cy + 4.6} ${cx + 0.8},${cy + 9.2}`}
              fill={SCH_COLORS.symbolBlue}
            />
          ) : (
            <polygon
              points={`${cx + 7.5},${cy + 10.6} ${cx + 2.0},${cy + 10.2} ${cx + 4.6},${cy + 5.8}`}
              fill={SCH_COLORS.symbolBlue}
            />
          )}
        </>
      )}
      <text x={cx + 20} y={cy - 2} fontSize="8.5" fontFamily="serif" fontWeight="bold" fill={SCH_COLORS.valueText}>
        {refDes}
      </text>
      <text x={cx + 20} y={cy + 8} fontSize="7.8" fontFamily="serif" fill={SCH_COLORS.pinName}>
        {value}
      </text>
    </g>
  );
};

/**
 * Quartz Crystal Symbol centered at (cx, cy).
 * Horizontal terminal span = 44px (x +/- 22).
 */
export const CrystalSymbol: React.FC<{
  cx: number;
  cy: number;
  refDes: string;
  value: string;
}> = ({ cx, cy, refDes, value }) => (
  <g>
    <line x1={cx - 22} y1={cy} x2={cx - 7} y2={cy} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
    <line x1={cx + 7} y1={cy} x2={cx + 22} y2={cy} stroke={SCH_COLORS.wireBlue} strokeWidth={1.45} />
    <line x1={cx - 7} y1={cy - 7} x2={cx - 7} y2={cy + 7} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.7} />
    <line x1={cx + 7} y1={cy - 7} x2={cx + 7} y2={cy + 7} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.7} />
    <rect x={cx - 4} y={cy - 8.5} width={8} height={17} fill={SCH_COLORS.bodyFill} stroke={SCH_COLORS.symbolBlue} strokeWidth={1.4} />
    <text x={cx} y={cy - 12} fontSize="8.5" fontFamily="serif" fontWeight="bold" fill={SCH_COLORS.valueText} textAnchor="middle">
      {refDes}
    </text>
    <text x={cx} y={cy + 17} fontSize="7.8" fontFamily="serif" fill={SCH_COLORS.pinName} textAnchor="middle">
      {value}
    </text>
  </g>
);
