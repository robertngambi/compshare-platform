import React, { useState, useRef } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { ElectronicComponent } from '../types';
import { resolveFootprintStyle } from '../utils/packageLibrary';

interface FootprintViewerProps {
  component: ElectronicComponent;
}

export const FootprintViewer: React.FC<FootprintViewerProps> = ({ component }) => {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });

  const onMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    dragStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setPan({
      x: e.clientX - dragStart.current.x,
      y: e.clientY - dragStart.current.y,
    });
  };

  const onMouseUp = () => setIsDragging(false);

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.85;
    setScale(prev => Math.max(0.4, Math.min(prev * factor, 4.0)));
  };

  const pkg = component.packageType || 'SOIC-8';
  const pkgUpper = pkg.toUpperCase();
  const fam = component.packageSpec?.family;
  const styleCode = resolveFootprintStyle(fam, pkg);
  const isDip = styleCode === 'STANDARD' && (pkgUpper.includes('DIP') || fam === 'DIP' || fam === 'SDIP');
  const isSot = pkgUpper.includes('SOT');
  const isQfn = pkgUpper.includes('QFN') || pkgUpper.includes('MLF') || fam === 'QFN' || fam === 'MLF';
  const isQfp = pkgUpper.includes('QFP') || pkgUpper.includes('PLCC') || pkgUpper.includes('LCC') || fam === 'QFP' || fam === 'PLCC';
  const isBga =
    pkgUpper.includes('BGA') ||
    pkgUpper.includes('PGA') ||
    fam === 'BGA' ||
    fam === 'BGA-ZIGZAG' ||
    fam === 'PGA';
  const isPga = pkgUpper.includes('PGA') || fam === 'PGA';

  const pads =
    component.pads && component.pads.length > 0
      ? component.pads
      : [
          { number: 1, x: -2.7, y: -1.905, width: 1.55, height: 0.65, shape: 'rect' as const, type: 'smd' as const },
          { number: 2, x: -2.7, y: -0.635, width: 1.55, height: 0.65, shape: 'rect' as const, type: 'smd' as const },
          { number: 3, x: -2.7, y: 0.635, width: 1.55, height: 0.65, shape: 'rect' as const, type: 'smd' as const },
          { number: 4, x: -2.7, y: 1.905, width: 1.55, height: 0.65, shape: 'rect' as const, type: 'smd' as const },
          { number: 5, x: 2.7, y: 1.905, width: 1.55, height: 0.65, shape: 'rect' as const, type: 'smd' as const },
          { number: 6, x: 2.7, y: 0.635, width: 1.55, height: 0.65, shape: 'rect' as const, type: 'smd' as const },
          { number: 7, x: 2.7, y: -0.635, width: 1.55, height: 0.65, shape: 'rect' as const, type: 'smd' as const },
          { number: 8, x: 2.7, y: -1.905, width: 1.55, height: 0.65, shape: 'rect' as const, type: 'smd' as const },
        ];

  // Auto-calculate mmToPx from overall footprint bounding box so any chip size fits crisply in view
  const maxAbsX = Math.max(
    component.packageSpec?.dimensions.D ? component.packageSpec.dimensions.D / 2 : 2,
    ...pads.map(p => Math.abs(p.x) + p.width / 2),
    1.5
  );
  const maxAbsY = Math.max(
    component.packageSpec?.dimensions.E ? component.packageSpec.dimensions.E / 2 : 2,
    ...pads.map(p => Math.abs(p.y) + p.height / 2),
    1.5
  );
  const maxExtentMm = Math.max(maxAbsX, maxAbsY);
  const mmToPx = Math.min(44, Math.max(8, 80 / maxExtentMm));

  const bodyHalfW =
    (component.packageSpec?.dimensions.D
      ? component.packageSpec.dimensions.D / 2
      : isDip
      ? 3.0
      : isSot
      ? 0.9
      : 2.0) * mmToPx;
  const bodyHalfH =
    (component.packageSpec?.dimensions.E
      ? component.packageSpec.dimensions.E / 2
      : isDip
      ? 4.8
      : isSot
      ? 1.5
      : 2.6) * mmToPx;

  // Silkscreen corner L-brackets sit directly along the D x E chip outline (where the faint dotted line sits)
  // across QFN, QFP, BGA, PGA, PLCC/LCC, and MLF packages.
  const bracketHalfW = bodyHalfW;
  const bracketHalfH = bodyHalfH;

  // Calculate safe arm length so L-brackets trace D x E corners cleanly without crossing copper pads
  const outerNonThermalPads = pads.filter(p => !p.isThermalPad);
  const topBottomPads = outerNonThermalPads.filter(p => Math.abs(p.y) >= Math.abs(p.x));
  const leftRightPads = outerNonThermalPads.filter(p => Math.abs(p.x) > Math.abs(p.y));

  const maxSpanXOnTopBot =
    topBottomPads.length > 0
      ? Math.max(...topBottomPads.map(p => (Math.abs(p.x) + p.width / 2) * mmToPx))
      : 0;
  const maxSpanYOnLeftRight =
    leftRightPads.length > 0
      ? Math.max(...leftRightPads.map(p => (Math.abs(p.y) + p.height / 2) * mmToPx))
      : 0;

  const freeCornerX = isBga ? bracketHalfW * 0.28 : Math.max(4, bracketHalfW - maxSpanXOnTopBot - 2);
  const freeCornerY = isBga ? bracketHalfH * 0.28 : Math.max(4, bracketHalfH - maxSpanYOnLeftRight - 2);
  const bracketArm = Math.min(18, Math.max(4.5, Math.min(freeCornerX, freeCornerY)));

  // Pin 1 coordinates for placing the Pin 1 Index Dot accurately
  const firstPad = pads.find(p => !p.isThermalPad) || pads[0];
  const pin1X = firstPad ? firstPad.x * mmToPx : -bodyHalfW;
  const pin1Y = firstPad ? firstPad.y * mmToPx : -bodyHalfH;
  const hasDrcCollision = Boolean(component.drcReport && !component.drcReport.passed);

  return (
    <div
      className="relative w-full h-full min-h-[220px] bg-black border border-neutral-800 rounded overflow-hidden select-none cursor-grab active:cursor-grabbing flex items-center justify-center"
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
      onWheel={onWheel}
    >
      {/* Subtle CAD Coordinate Grid */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-20">
        <defs>
          <pattern id="footprintGrid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#00e5ff" strokeWidth="0.4" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#footprintGrid)" />
      </svg>

      {/* Footprint Graphics */}
      <div
        className="transition-transform duration-75 origin-center"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
        }}
      >
        <svg width="260" height="220" viewBox="-130 -110 260 220" className="overflow-visible">
          {/* Chip D x E Outline Reference Line (faint dotted guide underneath D x E corner silkscreen) */}
          {(isQfn || isQfp || isBga) && (
            <rect
              x={-bodyHalfW}
              y={-bodyHalfH}
              width={bodyHalfW * 2}
              height={bodyHalfH * 2}
              fill="none"
              stroke="#0ea5e9"
              strokeWidth="0.7"
              strokeDasharray="2.5 2.5"
              opacity="0.45"
            />
          )}

          {/* BGA / PGA Systematic Coordinate Row & Column Axis Labels */}
          {isBga && (() => {
            const specCols = component.packageSpec?.bgaCols;
            const specRows = component.packageSpec?.bgaRows;
            const pitch = component.packageSpec?.dimensions.e || 0.8;
            const xCols =
              specCols && specCols >= 2 && pitch > 0
                ? Array.from({ length: specCols }, (_, c) => Number(((c - (specCols - 1) / 2) * pitch).toFixed(3)))
                : Array.from(new Set(pads.map(p => Number(p.x.toFixed(3))))).sort((a, b) => a - b);
            const yRows =
              specRows && specRows >= 2 && pitch > 0
                ? Array.from({ length: specRows }, (_, r) => Number(((r - (specRows - 1) / 2) * pitch).toFixed(3)))
                : Array.from(new Set(pads.map(p => Number(p.y.toFixed(3))))).sort((a, b) => a - b);
            const colLabelY = Math.min(-bodyHalfH - 5, (yRows[0] ?? 0) * mmToPx - 10);
            const rowLabelX = Math.min(-bodyHalfW - 6, (xCols[0] ?? 0) * mmToPx - 10);
            const axisFont = Math.max(3.4, Math.min(6.2, 62 / Math.max(xCols.length, yRows.length, 4)));
            const rowAlphabet = 'ABCDEFGHJKLMNPRTUVWY';
            const getRowChar = (idx: number) =>
              idx < rowAlphabet.length
                ? rowAlphabet[idx]
                : `${rowAlphabet[Math.floor((idx - rowAlphabet.length) / rowAlphabet.length)] || 'A'}${rowAlphabet[(idx - rowAlphabet.length) % rowAlphabet.length]}`;

            return (
              <g fontFamily="monospace" fontSize={axisFont} fill="#38bdf8" fontWeight="bold" opacity="0.88">
                {xCols.map((cxMm, cIdx) => (
                  <text key={`col-hdr-${cIdx}`} x={cxMm * mmToPx} y={colLabelY} textAnchor="middle">
                    {cIdx + 1}
                  </text>
                ))}
                {yRows.map((ryMm, rIdx) => (
                  <text key={`row-hdr-${rIdx}`} x={rowLabelX} y={ryMm * mmToPx + axisFont * 0.35} textAnchor="end">
                    {getRowChar(rIdx)}
                  </text>
                ))}
              </g>
            );
          })()}

          {/* Silkscreen Layer matching Reference Diagrams A..G and Standard IC packages */}
          {styleCode === 'A' ? (() => {
            const pMinX = Math.min(...pads.map(p => (p.x - p.width / 2) * mmToPx), -bodyHalfW);
            const pMaxX = Math.max(...pads.map(p => (p.x + p.width / 2) * mmToPx), bodyHalfW);
            const pMaxY = Math.max(...pads.map(p => (Math.abs(p.y) + p.height / 2) * mmToPx), bodyHalfH);
            const xL = pMinX - 4.5;
            const xR = pMaxX + 4.5;
            const yT = -(pMaxY + 4.5);
            const yB = pMaxY + 4.5;
            const arm = Math.max(5, Math.min(12, (xR - xL) * 0.24));
            return (
              <g stroke="#ffffff" strokeWidth="2.1" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d={`M ${xL + arm} ${yT} L ${xL} ${yT} L ${xL} ${yB} L ${xL + arm} ${yB}`} />
                <path d={`M ${xR - arm} ${yT} L ${xR} ${yT} L ${xR} ${yB} L ${xR - arm} ${yB}`} />
              </g>
            );
          })() : styleCode === 'B' ? (() => {
            const pMinX = Math.min(...pads.map(p => (p.x - p.width / 2) * mmToPx), -bodyHalfW);
            const pMaxX = Math.max(...pads.map(p => (p.x + p.width / 2) * mmToPx), bodyHalfW);
            const pMaxY = Math.max(...pads.map(p => (Math.abs(p.y) + p.height / 2) * mmToPx), bodyHalfH);
            const xL = pMinX - 5.5;
            const xR = pMaxX + 4.5;
            const yT = -(pMaxY + 4.5);
            const yB = pMaxY + 4.5;
            const arm = Math.max(5, Math.min(12, (xR - xL) * 0.25));
            return (
              <g stroke="#ffffff" fill="none" strokeLinecap="round" strokeLinejoin="round">
                {/* Heavy Cathode Bar (K) over left Pin 1 */}
                <line x1={xL} y1={yT - 1} x2={xL} y2={yB + 1} strokeWidth="5.2" />
                <line x1={xL} y1={yT} x2={xL + arm * 1.15} y2={yT} strokeWidth="2.2" />
                <line x1={xL} y1={yB} x2={xL + arm * 1.15} y2={yB} strokeWidth="2.2" />
                {/* Anode U-Bracket (A) around right Pin 2 */}
                <path d={`M ${xR - arm} ${yT} L ${xR} ${yT} L ${xR} ${yB} L ${xR - arm} ${yB}`} strokeWidth="2.0" />
              </g>
            );
          })() : styleCode === 'C' ? (() => {
            const sortedPads = [...pads].sort((a, b) => a.x - b.x);
            const leftInnerX = sortedPads[0] ? (sortedPads[0].x + sortedPads[0].width / 2) * mmToPx : -8;
            const rightInnerX = sortedPads[1] ? (sortedPads[1].x - sortedPads[1].width / 2) * mmToPx : 8;
            const gapMid = (leftInnerX + rightInnerX) / 2;
            const barHalfW = Math.max(4.5, (rightInnerX - leftInnerX) * 0.42);
            const yEdge = Math.max(bodyHalfH + 3.5, ...pads.map(p => (Math.abs(p.y) + p.height / 2) * mmToPx + 2.5));
            return (
              <g stroke="#ffffff" strokeWidth="2.4" fill="none" strokeLinecap="round">
                <line x1={gapMid - barHalfW} y1={-yEdge} x2={gapMid + barHalfW} y2={-yEdge} />
                <line x1={gapMid - barHalfW} y1={yEdge} x2={gapMid + barHalfW} y2={yEdge} />
              </g>
            );
          })() : styleCode === 'D' ? (() => {
            const pMinX = Math.min(...pads.map(p => (p.x - p.width / 2) * mmToPx), -bodyHalfW);
            const pMaxX = Math.max(...pads.map(p => (p.x + p.width / 2) * mmToPx), bodyHalfW);
            const pMinY = Math.min(...pads.map(p => (p.y - p.height / 2) * mmToPx));
            const pMaxY = Math.max(...pads.map(p => (p.y + p.height / 2) * mmToPx));
            const xL = Math.min(-bodyHalfW, pMinX) - 5.5;
            const xR = Math.max(bodyHalfW, pMaxX) + 5.5;
            const yT = Math.min(-bodyHalfH * 0.72, pMinY - 12);
            const yB = pMaxY + 6.5;
            const w = xR - xL;
            const h = yB - yT;
            const tabH = Math.max(6, Math.min(12, h * 0.22));
            return (
              <g>
                <rect x={xL} y={yT} width={w} height={h} rx="4" fill="none" stroke="#ffffff" strokeWidth="2.2" />
                <rect x={xL} y={yT} width={w} height={tabH} rx="2" fill="#ffffff" />
              </g>
            );
          })() : styleCode === 'E' ? (() => {
            const pMinX = Math.min(...pads.map(p => (p.x - p.width / 2) * mmToPx));
            const pMaxX = Math.max(...pads.map(p => (p.x + p.width / 2) * mmToPx));
            const pMinY = Math.min(...pads.map(p => (p.y - p.height / 2) * mmToPx));
            const pMaxY = Math.max(...pads.map(p => (p.y + p.height / 2) * mmToPx));
            const xFlat = Math.max(pMaxX + 5.5, 16);
            const yTop = Math.min(pMinY - 9, -24);
            const yBot = Math.max(pMaxY + 9, 24);
            const rY = (yBot - yTop) / 2;
            const rX = Math.max(rY * 0.92, xFlat - pMinX + 12);
            const xMid = xFlat - rX * 0.28;
            return (
              <path
                d={`M ${xFlat} ${yTop} L ${xMid} ${yTop} A ${rX} ${rY} 0 0 0 ${xMid} ${yBot} L ${xFlat} ${yBot} Z`}
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
            );
          })() : styleCode === 'F' ? (() => {
            const r = Math.max(
              bodyHalfW,
              bodyHalfH,
              ...pads.map(p => (Math.abs(p.x) + p.width / 2) * mmToPx + 5.5),
              ...pads.map(p => (Math.abs(p.y) + p.height / 2) * mmToPx + 5.5)
            );
            return (
              <g>
                {/* Left (-X, Pin 2 Negative) filled white semicircle; Right (+X, Pin 1 Positive) dark */}
                <path d={`M 0 -${r} A ${r} ${r} 0 0 0 0 ${r} Z`} fill="#ffffff" />
                <circle cx="0" cy="0" r={r} fill="none" stroke="#ffffff" strokeWidth="2.3" />
                <text x={r * 0.54} y={-r * 0.48} fill="#ffffff" fontSize="11" fontWeight="bold" textAnchor="middle">+</text>
              </g>
            );
          })() : styleCode === 'G' ? (() => {
            const sortedPads = [...pads].sort((a, b) => a.x - b.x);
            const leftPadEdge = sortedPads[0] ? (sortedPads[0].x + sortedPads[0].width / 2) * mmToPx : -14;
            const rightPadEdge = sortedPads[1] ? (sortedPads[1].x - sortedPads[1].width / 2) * mmToPx : 14;
            const plateOffset = Math.max(2.5, Math.min(5.5, (rightPadEdge - leftPadEdge) * 0.16));
            const plateHalfH = Math.max(7, bodyHalfH * 0.58);
            const rx = Math.max(Math.abs(sortedPads[1]?.x ?? 2.5) * mmToPx + 14, bodyHalfW + 3);
            const ry = Math.max(bodyHalfH + 3, 14);
            return (
              <g stroke="#ffffff" fill="none" strokeLinecap="round">
                <rect x={-rx} y={-ry} width={rx * 2} height={ry * 2} rx={ry} strokeWidth="1.6" opacity="0.6" />
                <line x1={leftPadEdge + 3} y1="0" x2={-plateOffset} y2="0" strokeWidth="2.0" />
                <line x1={-plateOffset} y1={-plateHalfH} x2={-plateOffset} y2={plateHalfH} strokeWidth="2.4" />
                <line x1={plateOffset} y1={-plateHalfH} x2={plateOffset} y2={plateHalfH} strokeWidth="2.4" />
                <line x1={plateOffset} y1="0" x2={rightPadEdge - 3} y2="0" strokeWidth="2.0" />
              </g>
            );
          })() : styleCode === 'PKO' ? (() => {
            const r = Math.max(
              bodyHalfW,
              bodyHalfH,
              ...pads.map(p => (Math.abs(p.x) + p.width / 2) * mmToPx + 8),
              ...pads.map(p => (Math.abs(p.y) + p.height / 2) * mmToPx + 8)
            );
            return <circle cx="0" cy="0" r={r} fill="none" stroke="#ffffff" strokeWidth="2.3" />;
          })() : styleCode === 'TOROID' ? (() => {
            const rx = Math.max(bodyHalfW, ...pads.map(p => (Math.abs(p.x) + p.width / 2) * mmToPx + 9));
            const ry = Math.max(bodyHalfH, ...pads.map(p => (Math.abs(p.y) + p.height / 2) * mmToPx + 9));
            return (
              <g fill="none" stroke="#ffffff" strokeWidth="2.2">
                <rect x={-rx} y={-ry} width={rx * 2} height={ry * 2} rx={Math.min(10, ry * 0.35)} />
                <line x1={-rx + 5} y1={-ry * 0.35} x2={rx - 5} y2={-ry * 0.35} strokeDasharray="5 4" opacity="0.55" strokeWidth="1.5" />
                <line x1={-rx + 5} y1={ry * 0.35} x2={rx - 5} y2={ry * 0.35} strokeDasharray="5 4" opacity="0.55" strokeWidth="1.5" />
              </g>
            );
          })() : styleCode === 'TBLOCK' ? (() => {
            const pMinX = Math.min(...pads.map(p => (p.x - p.width / 2) * mmToPx));
            const pMaxX = Math.max(...pads.map(p => (p.x + p.width / 2) * mmToPx));
            const pMinY = Math.min(...pads.map(p => (p.y - p.height / 2) * mmToPx));
            const pMaxY = Math.max(...pads.map(p => (p.y + p.height / 2) * mmToPx));
            const xL = Math.min(-bodyHalfW, pMinX - 10);
            const xR = Math.max(bodyHalfW, pMaxX + 10);
            const yT = Math.min(-bodyHalfH, pMinY - 12);
            const yB = Math.max(bodyHalfH, pMaxY + 16);
            const h = yB - yT;
            const divY = yB - Math.max(11, h * 0.22);
            return (
              <g fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinejoin="round">
                <rect x={xL} y={yT} width={xR - xL} height={h} />
                <line x1={xL} y1={divY} x2={xR} y2={divY} />
              </g>
            );
          })() : styleCode === 'TANT' ? (() => {
            const p0 = pads[0];
            if (!p0) return null;
            const m = 5;
            const rw = p0.width * mmToPx + m * 2;
            const rh = p0.height * mmToPx + m * 2;
            return (
              <rect
                x={p0.x * mmToPx - rw / 2}
                y={p0.y * mmToPx - rh / 2}
                width={rw}
                height={rh}
                rx={Math.min(8, Math.min(rw, rh) * 0.24)}
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.5"
              />
            );
          })() : styleCode === 'DIODE_SMD_U' ? (() => {
            const p0 = pads[0];
            const p1 = pads[1];
            if (!p0 || !p1) return null;
            const m = 5;
            const cx0 = p0.x * mmToPx;
            const cy0 = p0.y * mmToPx;
            const hw = (p0.width * mmToPx) / 2 + m;
            const hh = (p0.height * mmToPx) / 2 + m;
            const r = Math.min(7, Math.min(hw, hh) * 0.42);
            const isHoriz = Math.abs(p1.x - p0.x) >= Math.abs(p1.y - p0.y);
            const d = isHoriz
              ? (() => {
                  const dir = p0.x <= p1.x ? -1 : 1;
                  const ox = cx0 + dir * hw;
                  return `M ${cx0} ${cy0 - hh} L ${ox - dir * r} ${cy0 - hh} Q ${ox} ${cy0 - hh} ${ox} ${cy0 - hh + r} L ${ox} ${cy0 + hh - r} Q ${ox} ${cy0 + hh} ${ox - dir * r} ${cy0 + hh} L ${cx0} ${cy0 + hh}`;
                })()
              : (() => {
                  const dir = p0.y <= p1.y ? -1 : 1;
                  const oy = cy0 + dir * hh;
                  return `M ${cx0 - hw} ${cy0} L ${cx0 - hw} ${oy - dir * r} Q ${cx0 - hw} ${oy} ${cx0 - hw + r} ${oy} L ${cx0 + hw - r} ${oy} Q ${cx0 + hw} ${oy} ${cx0 + hw} ${oy - dir * r} L ${cx0 + hw} ${cy0}`;
                })();
            return <path d={d} fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />;
          })() : styleCode === 'SIL_BOX' || styleCode === 'DIL_BOX' ? (() => {
            const padOff = 7;
            const xL = Math.min(-bodyHalfW, ...pads.map(p => (p.x - p.width / 2) * mmToPx - padOff));
            const xR = Math.max(bodyHalfW, ...pads.map(p => (p.x + p.width / 2) * mmToPx + padOff));
            const yT = Math.min(-bodyHalfH, ...pads.map(p => (p.y - p.height / 2) * mmToPx - padOff));
            const yB = Math.max(bodyHalfH, ...pads.map(p => (p.y + p.height / 2) * mmToPx + padOff));
            return <rect x={xL} y={yT} width={xR - xL} height={yB - yT} fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinejoin="round" />;
          })() : styleCode === 'LED_THT_D' ? (() => {
            const r = Math.max(bodyHalfW, bodyHalfH, ...pads.map(p => (Math.abs(p.x) + p.width / 2) * mmToPx + 6));
            const flatX = -r * 0.78;
            const dy = Math.sqrt(Math.max(0, r * r - flatX * flatX));
            return <path d={`M ${flatX} ${-dy} A ${r} ${r} 0 1 1 ${flatX} ${dy} Z`} fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinejoin="round" />;
          })() : styleCode === 'RES_AXIAL_H' || styleCode === 'DIODE_AXIAL_I' ? (() => {
            const sortedPads = [...pads].sort((a, b) => a.x - b.x);
            const lIn = sortedPads[0] ? (sortedPads[0].x + sortedPads[0].width / 2) * mmToPx : -25;
            const rIn = sortedPads[1] ? (sortedPads[1].x - sortedPads[1].width / 2) * mmToPx : 25;
            const gap = Math.max(16, rIn - lIn);
            const bw = Math.max(18, gap * 0.62);
            const bh = Math.max(14, Math.min(bodyHalfH * 1.9, bw * 0.56));
            const bandW = bw * 0.24;
            return (
              <g fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1={lIn + 2} y1="0" x2={-bw / 2} y2="0" />
                <line x1={bw / 2} y1="0" x2={rIn - 2} y2="0" />
                <rect x={-bw / 2} y={-bh / 2} width={bw} height={bh} />
                {styleCode === 'DIODE_AXIAL_I' && (
                  <rect x={-bw / 2} y={-bh / 2} width={bandW} height={bh} fill="#ffffff" />
                )}
              </g>
            );
          })() : styleCode === 'CBB_J' ? (() => {
            const sortedPads = [...pads].sort((a, b) => a.x - b.x);
            const lIn = sortedPads[0] ? (sortedPads[0].x + sortedPads[0].width / 2) * mmToPx : -28;
            const rIn = sortedPads[1] ? (sortedPads[1].x - sortedPads[1].width / 2) * mmToPx : 28;
            const bw = Math.max(36, (rIn - lIn) * 0.78);
            const bh = Math.max(24, Math.min(bodyHalfH * 1.75, bw * 0.65));
            const pOff = Math.max(3.5, bw * 0.08);
            const pH = Math.max(7, bh * 0.34);
            return (
              <g fill="none" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <rect x={-bw / 2} y={-bh / 2} width={bw} height={bh} rx={Math.min(8, bh * 0.22)} />
                <line x1={-bw * 0.34} y1="0" x2={-pOff} y2="0" />
                <line x1={-pOff} y1={-pH} x2={-pOff} y2={pH} strokeWidth="2.6" />
                <line x1={pOff} y1={-pH} x2={pOff} y2={pH} strokeWidth="2.6" />
                <line x1={pOff} y1="0" x2={bw * 0.34} y2="0" />
              </g>
            );
          })() : styleCode === 'CAP_ALU_K' ? (() => {
            const xL = Math.min(-bodyHalfW, ...pads.map(p => (p.x - p.width / 2) * mmToPx - 3));
            const xR = Math.max(bodyHalfW, ...pads.map(p => (p.x + p.width / 2) * mmToPx + 3));
            const yT = Math.min(-bodyHalfH, ...pads.map(p => (p.y - p.height / 2) * mmToPx - 6));
            const yB = Math.max(bodyHalfH, ...pads.map(p => (p.y + p.height / 2) * mmToPx + 6));
            const ch = Math.max(8, Math.min(20, (xR - xL) * 0.26));
            const yMidT = Math.min(-6, -bodyHalfH * 0.55);
            const yMidB = Math.max(6, bodyHalfH * 0.55);
            return (
              <g fill="none" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <polyline points={`${xL},${yMidT} ${xL + ch},${yT} ${xR},${yT} ${xR},${yMidT}`} />
                <polyline points={`${xL},${yMidB} ${xL + ch},${yB} ${xR},${yB} ${xR},${yMidB}`} />
              </g>
            );
          })() : isDip && !isPga ? (() => {
            /* DIP Silkscreen with Top U-Notch & Inner Top-Left Pin 1 Dot cleanly inside enlarged pads (Image 3 Pic A) */
            const minInnerPadPx =
              leftRightPads.length > 0
                ? Math.min(...leftRightPads.map(p => Math.abs(p.x) * mmToPx - (p.width * mmToPx) / 2))
                : bodyHalfW;
            const maxOuterPadYPx =
              leftRightPads.length > 0
                ? Math.max(...leftRightPads.map(p => Math.abs(p.y) * mmToPx + (p.height * mmToPx) / 2))
                : bodyHalfH;
            const silkHalfW =
              leftRightPads.length > 0 ? Math.max(12, Math.min(bodyHalfW, minInnerPadPx - 2.5)) : bodyHalfW;
            const silkHalfH = Math.max(bodyHalfH, maxOuterPadYPx + 1.5);
            const notchR = Math.min(10, Math.max(5, silkHalfW * 0.36));

            return (
              <g stroke="#00e5ff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path
                  d={`M -${silkHalfW} -${silkHalfH}
                     L -${notchR} -${silkHalfH}
                     A ${notchR} ${notchR} 0 0 0 ${notchR} -${silkHalfH}
                     L ${silkHalfW} -${silkHalfH}
                     L ${silkHalfW} ${silkHalfH}
                     L -${silkHalfW} ${silkHalfH} Z`}
                />
                <circle cx={-silkHalfW + 7} cy={-silkHalfH + 7} r="3.8" fill="#00e5ff" stroke="none" />
                <text x="0" y="4" fill="#00e5ff" fontSize="9.5" fontFamily="monospace" textAnchor="middle" stroke="none">
                  U1 ({pkg})
                </text>
              </g>
            );
          })() : isQfn || isQfp || isBga ? (() => {
            const chamfer = isQfp ? Math.max(4, Math.min(bodyHalfW, bodyHalfH) * 0.14) : 0;
            return (
              /* White L-Shaped Corner Silkscreen Brackets placed right along D x E + Solid White Pin 1 Index Dot */
              <g stroke="#ffffff" strokeWidth="2.3" fill="none" strokeLinecap="round" strokeLinejoin="round">
                {/* QFP 4-Corner Chamfered Package Body Outline matching physical QFP IC */}
                {isQfp && (
                  <polygon
                    points={`
                      ${-bodyHalfW + chamfer},${-bodyHalfH}
                      ${bodyHalfW - chamfer},${-bodyHalfH}
                      ${bodyHalfW},${-bodyHalfH + chamfer}
                      ${bodyHalfW},${bodyHalfH - chamfer}
                      ${bodyHalfW - chamfer},${bodyHalfH}
                      ${-bodyHalfW + chamfer},${bodyHalfH}
                      ${-bodyHalfW},${bodyHalfH - chamfer}
                      ${-bodyHalfW},${-bodyHalfH + chamfer}
                    `}
                    stroke="#38bdf8"
                    strokeWidth="1.4"
                    strokeLinejoin="miter"
                    fill="rgba(56, 189, 248, 0.05)"
                    opacity="0.9"
                  />
                )}

                {/* Top-Left Corner Bracket */}
                <path
                  d={`M ${-bracketHalfW} ${-bracketHalfH + bracketArm} L ${-bracketHalfW} ${-bracketHalfH} L ${
                    -bracketHalfW + bracketArm
                  } ${-bracketHalfH}`}
                />
                {/* Top-Right Corner Bracket */}
                <path
                  d={`M ${bracketHalfW - bracketArm} ${-bracketHalfH} L ${bracketHalfW} ${-bracketHalfH} L ${bracketHalfW} ${
                    -bracketHalfH + bracketArm
                  }`}
                />
                {/* Bottom-Left Corner Bracket */}
                <path
                  d={`M ${-bracketHalfW} ${bracketHalfH - bracketArm} L ${-bracketHalfW} ${bracketHalfH} L ${
                    -bracketHalfW + bracketArm
                  } ${bracketHalfH}`}
                />
                {/* Bottom-Right Corner Bracket */}
                <path
                  d={`M ${bracketHalfW - bracketArm} ${bracketHalfH} L ${bracketHalfW} ${bracketHalfH} L ${bracketHalfW} ${
                    bracketHalfH - bracketArm
                  }`}
                />

                {/* Solid White Pin 1 / A1 Index Dot (Top-Left outside Pin 1) */}
                <circle
                  cx={isBga ? -bracketHalfW - 7 : pin1X - (firstPad.width * mmToPx) / 2 - 7}
                  cy={isBga ? -bracketHalfH + 4 : pin1Y}
                  r="4"
                  fill="#ffffff"
                  stroke="none"
                />
              </g>
            );
          })() : (() => {
            /* SMT Silkscreen (SOIC / SOP / TSSOP / SOT) — closed U-notch outline cleanly inside enlarged copper pads (Image 3 Pic B) */
            const minInnerPadPx =
              leftRightPads.length > 0
                ? Math.min(...leftRightPads.map(p => Math.abs(p.x) * mmToPx - (p.width * mmToPx) / 2))
                : bodyHalfW;
            const maxOuterPadYPx =
              leftRightPads.length > 0
                ? Math.max(...leftRightPads.map(p => Math.abs(p.y) * mmToPx + (p.height * mmToPx) / 2))
                : bodyHalfH;
            const silkHalfW =
              leftRightPads.length > 0 ? Math.max(8, Math.min(bodyHalfW, minInnerPadPx - 2.5)) : bodyHalfW;
            const silkHalfH = Math.max(bodyHalfH, maxOuterPadYPx + 2.5);
            const notchR = Math.min(9, Math.max(4.5, silkHalfW * 0.34));
            const pin1OuterLeftPx = firstPad
              ? (firstPad.x - firstPad.width / 2) * mmToPx
              : -silkHalfW;
            const pin1DotX = Math.min(-silkHalfW - 8, pin1OuterLeftPx - 7);
            const pin1DotY = firstPad ? firstPad.y * mmToPx : -silkHalfH + 10;

            return (
              <g stroke="#00e5ff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path
                  d={`M -${silkHalfW} -${silkHalfH}
                     L -${notchR} -${silkHalfH}
                     A ${notchR} ${notchR} 0 0 0 ${notchR} -${silkHalfH}
                     L ${silkHalfW} -${silkHalfH}
                     L ${silkHalfW} ${silkHalfH}
                     L -${silkHalfW} ${silkHalfH} Z`}
                />

                <circle cx={pin1DotX} cy={pin1DotY} r="4.0" fill="#00e5ff" stroke="none" />

                <text x="0" y="3.5" fill="#00e5ff" fontSize="9.5" fontFamily="monospace" textAnchor="middle" stroke="none">
                  {pkg}
                </text>
              </g>
            );
          })()}

          {/* Copper Pads */}
          {pads.map((pad, idx) => {
            const px = pad.x * mmToPx;
            const py = pad.y * mmToPx;

            // Center Exposed Thermal / GND Pad with Top-Left Chamfer pointing to Index (Image 2 C & Image 5)
            if (pad.isThermalPad || pad.shape === 'chamfer_rect') {
              const isOctPad = pad.shape === 'chamfer_rect' && !pad.isThermalPad;
              const sizeScale = isOctPad ? 1.12 : 1;
              const tw = pad.width * mmToPx * sizeScale;
              const th = pad.height * mmToPx * sizeScale;
              const chamfer = Math.min(tw, th) * (isOctPad ? 0.292893 : 0.2);
              const r = (pad.cornerRadius ? pad.cornerRadius * mmToPx : Math.min(tw, th) * 0.08);
              const left = px - tw / 2;
              const right = px + tw / 2;
              const top = py - th / 2;
              const bottom = py + th / 2;

              // Path: chamfer all 4 corners to regular octagon for chamfer_rect pads; keep top-left index chamfer for thermal pad
              const d = isOctPad
                ? `
                  M ${left + chamfer} ${top}
                  L ${right - chamfer} ${top}
                  L ${right} ${top + chamfer}
                  L ${right} ${bottom - chamfer}
                  L ${right - chamfer} ${bottom}
                  L ${left + chamfer} ${bottom}
                  L ${left} ${bottom - chamfer}
                  L ${left} ${top + chamfer}
                  Z
                `
                : `
                  M ${left + chamfer} ${top}
                  L ${right - r} ${top}
                  Q ${right} ${top} ${right} ${top + r}
                  L ${right} ${bottom - r}
                  Q ${right} ${bottom} ${right - r} ${bottom}
                  L ${left + r} ${bottom}
                  Q ${left} ${bottom} ${left} ${bottom - r}
                  L ${left} ${top + chamfer}
                  Z
                `;

              return (
                <g key={`thermal-${idx}`}>
                  <path
                    d={d}
                    fill="#ef4444"
                    stroke="none"
                  />
                  {isOctPad && pad.type === 'tht' ? (
                    <circle cx={px} cy={py} r={Math.min(tw, th) * 0.24} fill="#020617" />
                  ) : (
                    <text
                      x={px}
                      y={py + 3}
                      fontSize="8.5"
                      fontFamily="monospace"
                      fill="#ffffff"
                      textAnchor="middle"
                      fontWeight="bold"
                      opacity="0.85"
                    >
                      GND
                    </text>
                  )}
                </g>
              );
            }

            // Plated Through-Hole (THT) pad: Pin 1 rect, DIP Pins 2..N horizontal oblong, PGA/TO round
            if (pad.type === 'tht') {
              const padW = Math.max(4.0, pad.width * mmToPx);
              const padH = Math.max(4.0, pad.height * mmToPx);
              const minDim = Math.min(padW, padH);
              const drillRadius = Math.max(1.4, minDim * (fam === 'MOV' || pkgUpper.startsWith('MOV-') ? 0.36 : 0.28));
              const labelStr = String(pad.number);
              const thtFont = isPga
                ? Math.max(1.9, Math.min(5.8, (minDim / 2) * (labelStr.length >= 3 ? 0.62 : 0.85)))
                : 8.5;

              const isRectTht = pad.shape === 'rect';
              const isOblongTht = pad.shape === 'oblong' || pad.shape === 'oval';

              return (
                <g key={`pad-${pad.number}-${idx}`}>
                  {isRectTht ? (
                    <rect
                      x={px - padW / 2}
                      y={py - padH / 2}
                      width={padW}
                      height={padH}
                      rx={1.5}
                      fill="#dc2626"
                      stroke="#f87171"
                      strokeWidth="1.1"
                    />
                  ) : isOblongTht ? (
                    <rect
                      x={px - padW / 2}
                      y={py - padH / 2}
                      width={padW}
                      height={padH}
                      rx={Math.min(padW, padH) / 2}
                      fill="#dc2626"
                      stroke="#f87171"
                      strokeWidth="1.1"
                    />
                  ) : (
                    <circle
                      cx={px}
                      cy={py}
                      r={padW / 2}
                      fill="#b91c1c"
                      stroke="#f87171"
                      strokeWidth={isPga ? '0.6' : '1.2'}
                    />
                  )}
                  <circle cx={px} cy={py} r={drillRadius + (isPga ? 0.45 : 1.0)} fill="none" stroke="#fef08a" strokeWidth={isPga ? '0.45' : '0.9'} />
                  <circle cx={px} cy={py} r={drillRadius} fill="#020617" stroke="#0f172a" strokeWidth="0.75" />
                  <path
                    d={`M ${px - drillRadius * 0.72} ${py - drillRadius * 0.38} 
                       A ${drillRadius} ${drillRadius} 0 0 1 ${px + drillRadius * 0.72} ${py - drillRadius * 0.38} 
                       A ${drillRadius * 0.72} ${drillRadius * 0.72} 0 0 0 ${px - drillRadius * 0.72} ${py - drillRadius * 0.38}`}
                    fill="#1e293b"
                  />
                  {!isPga && (
                    <>
                      <line x1={px - 1.8} y1={py} x2={px + 1.8} y2={py} stroke="#475569" strokeWidth="0.55" />
                      <line x1={px} y1={py - 1.8} x2={px} y2={py + 1.8} stroke="#475569" strokeWidth="0.55" />
                    </>
                  )}
                  {(() => {
                    const isHorizontalRow = !isPga && Math.abs(py) < 0.01 && pads.filter(p => !p.isThermalPad).every(p => Math.abs(p.y) < 0.01);
                    const labelX = isPga ? px : isHorizontalRow ? px : px + (px < 0 ? -padW / 2 - 9 : padW / 2 + 9);
                    const labelY = isPga ? py + thtFont * 0.35 : isHorizontalRow ? py - padH / 2 - 5.5 : py + 3;
                    return (
                      <text
                        x={labelX}
                        y={labelY}
                        fontSize={thtFont}
                        fontFamily="monospace"
                        fill={isPga ? '#ffffff' : '#f87171'}
                        textAnchor="middle"
                        fontWeight="bold"
                      >
                        {isPga ? labelStr : `#${labelStr}`}
                      </text>
                    );
                  })()}
                </g>
              );
            }

            // Round SMD Pad (e.g. BGA / Zigzag BGA ball array) — always numbered cleanly for zoom inspection
            if (pad.shape === 'round') {
              const radius = Math.max(2.0, (pad.width * mmToPx) / 2);
              const labelStr = String(pad.number);
              const ballFont = Math.max(1.4, Math.min(4.8, radius * (labelStr.length >= 3 ? 0.5 : 0.7)));
              return (
                <g key={`bga-${pad.number}-${idx}`}>
                  <circle
                    cx={px}
                    cy={py}
                    r={radius}
                    fill="#ff2e00"
                    stroke="#ff6b4a"
                    strokeWidth="0.45"
                  />
                  <text
                    x={px}
                    y={py + ballFont * 0.35}
                    fontSize={ballFont}
                    fontFamily="monospace"
                    fill="#ffffff"
                    textAnchor="middle"
                    fontWeight="bold"
                  >
                    {labelStr}
                  </text>
                </g>
              );
            }

            // Rectangular / Oblong / Rounded-Corner SMD Copper Pad
            const padW = pad.width * mmToPx;
            const padH = pad.height * mmToPx;
            const cornerR =
              pad.shape === 'oblong'
                ? Math.max(1.5, Math.min(padW, padH) * 0.42)
                : pad.cornerRadius
                ? Math.max(1, pad.cornerRadius * mmToPx)
                : Math.max(1.2, Math.min(padW, padH) * 0.1);
            const labelStr = String(pad.number);
            const isVerticalPad = padH > padW * 1.35;
            const majorAxis = Math.max(padW, padH);
            const minorAxis = Math.min(padW, padH);
            const fitFont = Math.max(
              1.6,
              Math.min(
                9.5,
                minorAxis * 0.68,
                (majorAxis * 0.82) / Math.max(1, labelStr.length * 0.62)
              )
            );

            return (
              <g key={`pad-${pad.number}-${idx}`}>
                <rect
                  x={px - padW / 2}
                  y={py - padH / 2}
                  width={padW}
                  height={padH}
                  rx={cornerR}
                  fill={isQfn || isQfp ? '#ff0000' : '#b91c1c'}
                  stroke="#ef4444"
                  strokeWidth="0.9"
                />
                <text
                  x={px}
                  y={py}
                  dy={fitFont * 0.34}
                  transform={isVerticalPad ? `rotate(-90 ${px} ${py})` : undefined}
                  fontSize={fitFont}
                  fontFamily="monospace"
                  fill="#ffffff"
                  textAnchor="middle"
                  fontWeight="bold"
                >
                  {labelStr}
                </text>
              </g>
            );
          })}

          {/* Subtle center origin crosshair */}
          <line x1="-6" y1="0" x2="6" y2="0" stroke="#475569" strokeWidth="0.7" opacity="0.5" />
          <line x1="0" y1="-6" x2="0" y2="6" stroke="#475569" strokeWidth="0.7" opacity="0.5" />
        </svg>
      </div>

      {/* Floating Zoom & Reset Toolbar */}
      <div className="absolute bottom-2 right-2 flex items-center gap-1 bg-black/60 backdrop-blur-xs p-1 rounded-md text-white/90 text-xs shadow-md">
        <button
          onClick={() => setScale(s => Math.min(s * 1.25, 4.0))}
          title="Zoom In"
          className="p-1 hover:bg-white/20 rounded transition cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => setScale(s => Math.max(s * 0.8, 0.4))}
          title="Zoom Out"
          className="p-1 hover:bg-white/20 rounded transition cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => {
            setScale(1);
            setPan({ x: 0, y: 0 });
          }}
          title="Reset View"
          className="p-1 hover:bg-white/20 rounded transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <span className="px-1 text-[10px] text-gray-300 font-mono">{(scale * 100).toFixed(0)}%</span>
      </div>

      <div className="absolute top-2 left-2 pointer-events-none flex items-center gap-1.5">
        <span className="text-[10px] font-mono text-cyan-400 bg-black/75 px-1.5 py-0.5 rounded">
          {pkg} Footprint ({pads.filter(p => !p.isThermalPad).length} pads) • Drag/Zoom
        </span>
        {hasDrcCollision && (
          <span className="text-[10px] font-bold text-white bg-red-600/90 px-1.5 py-0.5 rounded">
            DRC TOUCH ERROR
          </span>
        )}
      </div>
    </div>
  );
};
