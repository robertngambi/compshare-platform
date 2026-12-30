import React, { useState, useEffect } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Eye, Layers, Move, Trash2, X } from 'lucide-react';
import { PcbCustomPadPreset, PcbLayerConfig, PcbLayerId } from '../../types';
import { RuleCheckIssue } from '../../utils/pcbProjectStorage';

interface RuleCheckModalProps {
  isOpen: boolean;
  mode: 'schematic' | 'pcb';
  seriousErrors: RuleCheckIssue[];
  warnings: RuleCheckIssue[];
  onClose: () => void;
}

export const RuleCheckModal: React.FC<RuleCheckModalProps> = ({
  isOpen,
  mode,
  seriousErrors,
  warnings,
  onClose,
}) => {
  if (!isOpen) return null;

  const isClean = seriousErrors.length === 0 && warnings.length === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden text-slate-900">
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            {isClean ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-400" />
            )}
            <h3 className="text-sm font-bold">
              {mode === 'schematic'
                ? 'Electrical Rule Check (ERC)'
                : 'Design Rule Check (DRC)'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-white/20 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto text-xs">
          {isClean ? (
            <div className="p-4 rounded-xl bg-emerald-50 flex items-center gap-3 text-emerald-900 font-bold">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
              <span>All {mode === 'schematic' ? 'ERC' : 'DRC'} checks passed with zero errors or warnings!</span>
            </div>
          ) : (
            <>
              {seriousErrors.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-extrabold text-red-700 uppercase text-[11px]">
                    Serious Errors ({seriousErrors.length})
                  </div>
                  {seriousErrors.map(err => (
                    <div
                      key={err.id}
                      className="p-2.5 rounded-lg bg-red-50 text-red-900 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-mono font-bold mr-1.5">[{err.code}]</span>
                        <span>{err.message}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {warnings.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-extrabold text-amber-700 uppercase text-[11px]">
                    Partial / Advisory Warnings ({warnings.length})
                  </div>
                  {warnings.map(warn => (
                    <div
                      key={warn.id}
                      className="p-2.5 rounded-lg bg-amber-50 text-amber-900 flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-mono font-bold mr-1.5">[{warn.code}]</span>
                        <span>{warn.message}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-4 py-2.5 bg-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

interface EditCreatePadModalProps {
  isOpen: boolean;
  initialBaseKind: PcbCustomPadPreset['baseKind'];
  initialName?: string;
  initialLength?: number;
  initialBreadth?: number;
  initialRadiusPct?: number;
  initialChamferPct?: number;
  initialOuterRadius?: number;
  initialDrillRadius?: number;
  initialAddStitches?: boolean;
  initialStitchCount?: number;
  onDelete?: () => void;
  onCancel: () => void;
  onConfirm: (preset: Omit<PcbCustomPadPreset, 'id'>) => void;
}

export const EditCreatePadModal: React.FC<EditCreatePadModalProps> = ({
  isOpen,
  initialBaseKind,
  initialName,
  initialLength,
  initialBreadth,
  initialRadiusPct,
  initialChamferPct,
  initialOuterRadius,
  initialDrillRadius,
  initialAddStitches,
  initialStitchCount,
  onDelete,
  onCancel,
  onConfirm,
}) => {
  const isTht = initialBaseKind.startsWith('tht');
  const isRound = initialBaseKind.endsWith('round');
  const isChamfer = initialBaseKind.endsWith('chamfer');
  const isSlot = initialBaseKind === 'tht_slot';
  const isThtRound = initialBaseKind === 'tht_round';
  const canStitch = isThtRound || isSlot;
  const defaultStitchCount = isSlot ? 8 : 6;
  const isRectFamily = !isRound && !isChamfer && !isSlot;

  const defaultTitle =
    initialBaseKind === 'tht_rect'
      ? 'Through-hole square / oblong pad'
      : initialBaseKind === 'tht_chamfer'
      ? 'Through-hole chamfered pad'
      : initialBaseKind === 'tht_round'
      ? 'Through-hole round pad'
      : initialBaseKind === 'tht_slot'
      ? 'Through-hole slot pad'
      : initialBaseKind === 'smd_rect'
      ? 'SMT square / oblong pad'
      : initialBaseKind === 'smd_chamfer'
      ? 'SMT chamfered pad'
      : 'SMT round pad';

  const [name, setName] = useState(initialName || '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [lengthMm, setLengthMm] = useState(initialLength ?? (isSlot ? 2.8 : 1.8));
  const [breadthMm, setBreadthMm] = useState(initialBreadth ?? 1.6);
  const [radiusPct, setRadiusPct] = useState(initialRadiusPct ?? 10);
  const [chamferPct, setChamferPct] = useState(initialChamferPct ?? 29.3);
  const [outerRadiusMm, setOuterRadiusMm] = useState(initialOuterRadius ?? 0.9);
  const [slotRadiusMm, setSlotRadiusMm] = useState(
    initialOuterRadius ?? (initialBreadth ? initialBreadth / 2 : 0.75)
  );
  const [drillRadiusMm, setDrillRadiusMm] = useState(
    isTht ? (initialDrillRadius ?? 0.4) : (initialDrillRadius ?? 0)
  );
  const [addStitches, setAddStitches] = useState(canStitch ? Boolean(initialAddStitches) : false);
  const [stitchCount, setStitchCount] = useState(
    initialStitchCount && initialStitchCount > 0 ? initialStitchCount : defaultStitchCount
  );

  // Movable dialog coordinates
  const [pos, setPos] = useState({ x: 320, y: 120 });
  const [dragging, setDragging] = useState<{ startX: number; startY: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    setName(initialName || '');
    setNameError(null);
    setLengthMm(initialLength ?? (isSlot ? 2.8 : 1.8));
    setBreadthMm(initialBreadth ?? 1.6);
    setRadiusPct(initialRadiusPct ?? 10);
    setChamferPct(initialChamferPct ?? 29.3);
    setOuterRadiusMm(initialOuterRadius ?? 0.9);
    setSlotRadiusMm(initialOuterRadius ?? (initialBreadth ? initialBreadth / 2 : 0.75));
    setDrillRadiusMm(isTht ? (initialDrillRadius ?? 0.4) : (initialDrillRadius ?? 0));
    setAddStitches(canStitch ? Boolean(initialAddStitches) : false);
    setStitchCount(
      initialStitchCount && initialStitchCount > 0 ? initialStitchCount : defaultStitchCount
    );
  }, [
    isOpen,
    initialBaseKind,
    initialName,
    initialLength,
    initialBreadth,
    initialRadiusPct,
    initialChamferPct,
    initialOuterRadius,
    initialDrillRadius,
    initialAddStitches,
    initialStitchCount,
    canStitch,
    defaultStitchCount,
    isSlot,
  ]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      setPos({
        x: Math.max(16, dragging.ox + (e.clientX - dragging.startX)),
        y: Math.max(48, dragging.oy + (e.clientY - dragging.startY)),
      });
    };
    const onUp = () => setDragging(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging]);

  if (!isOpen) return null;

  const isOblongFromRect = isRectFamily && radiusPct >= 50;

  const handleOk = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('Please enter a pad name before creating this pad.');
      return;
    }
    setNameError(null);

    const finalBreadth = isSlot ? Math.max(0.4, slotRadiusMm * 2) : breadthMm;
    const finalLength = isSlot ? Math.max(finalBreadth + 0.4, lengthMm) : lengthMm;
    const safeDrillR = isSlot
      ? Math.max(0.1, Math.min(drillRadiusMm, slotRadiusMm * 0.88))
      : drillRadiusMm;

    const shape: PcbCustomPadPreset['shape'] = isRound
      ? 'round'
      : isChamfer
      ? 'chamfer_rect'
      : isSlot
      ? 'slot'
      : isOblongFromRect
      ? 'oblong'
      : 'rect';

    const clampedStitches = Math.max(1, Math.min(64, Math.round(stitchCount || defaultStitchCount)));

    onConfirm({
      baseKind: initialBaseKind,
      name: trimmed,
      mountType: isTht ? 'tht' : 'smd',
      shape,
      lengthMm: isRound ? outerRadiusMm * 2 : finalLength,
      breadthMm: isRound ? outerRadiusMm * 2 : finalBreadth,
      radiusPct: !isRound && !isChamfer && !isSlot ? radiusPct : undefined,
      chamferPct: isChamfer ? 29.2893 : undefined,
      outerRadiusMm: isRound ? outerRadiusMm : isSlot ? slotRadiusMm : undefined,
      drillRadiusMm: isTht ? safeDrillR : isRound && drillRadiusMm > 0 ? safeDrillR : undefined,
      addStitches: canStitch ? addStitches : false,
      stitchCount: canStitch && addStitches ? clampedStitches : undefined,
    });
  };

  // Compute proportional live pad preview dimensions
  const prevW = isRound
    ? outerRadiusMm * 2
    : isSlot
    ? Math.max(slotRadiusMm * 2 + 0.4, lengthMm)
    : lengthMm;
  const prevH = isRound ? outerRadiusMm * 2 : isSlot ? Math.max(0.4, slotRadiusMm * 2) : breadthMm;
  const maxSpan = Math.max(prevW, prevH, 1);
  const scalePx = 58 / maxSpan;
  const drawW = Math.max(14, prevW * scalePx);
  const drawH = Math.max(14, prevH * scalePx);
  const drawDrillH = Math.max(4, Math.min(drawH * 0.8, drillRadiusMm * 2 * scalePx));
  const drawSlotHoleLen = Math.max(
    drawDrillH + 4,
    drawW - Math.max(6, (drawH - drawDrillH))
  );
  const rxPx = (Math.min(drawW, drawH) * Math.min(50, radiusPct || 0)) / 100;
  // True equal-sided regular octagon chamfer ratio: (1 - 1/sqrt(2))/2 = 0.292893
  const chPx = Math.min(drawW, drawH) * 0.292893;
  const drawDrillR = Math.min(Math.min(drawW, drawH) * 0.42, Math.max(2, drillRadiusMm * scalePx));

  // Preview stitch positions using the exact midpoint diameter formula: (drill + outer) / 2
  const previewStitches: Array<{ x: number; y: number }> = [];
  if (canStitch && addStitches) {
    const cnt = Math.max(1, Math.min(64, Math.round(stitchCount || defaultStitchCount)));
    if (isSlot) {
      const outerR = drawH / 2;
      const drillR = Math.min(outerR * 0.85, drawDrillH / 2);
      const rMid = (drillR + outerR) / 2;
      const straightLen = Math.max(0, drawW - drawH);
      const halfS = straightLen / 2;
      const arcLen = Math.PI * rMid;
      const perim = 2 * straightLen + 2 * arcLen;
      if (perim > 1e-4) {
        for (let i = 0; i < cnt; i++) {
          const s = (i / cnt) * perim;
          if (s < straightLen) previewStitches.push({ x: -halfS + s, y: -rMid });
          else if (s < straightLen + arcLen) {
            const a = -Math.PI / 2 + ((s - straightLen) / arcLen) * Math.PI;
            previewStitches.push({ x: halfS + Math.cos(a) * rMid, y: Math.sin(a) * rMid });
          } else if (s < 2 * straightLen + arcLen) {
            previewStitches.push({ x: halfS - (s - (straightLen + arcLen)), y: rMid });
          } else {
            const a = Math.PI / 2 + ((s - (2 * straightLen + arcLen)) / arcLen) * Math.PI;
            previewStitches.push({ x: -halfS + Math.cos(a) * rMid, y: Math.sin(a) * rMid });
          }
        }
      }
    } else if (isThtRound) {
      const rMid = (drawDrillR + drawW / 2) / 2;
      for (let i = 0; i < cnt; i++) {
        const theta = (i / cnt) * Math.PI * 2 - Math.PI / 2;
        previewStitches.push({ x: Math.cos(theta) * rMid, y: Math.sin(theta) * rMid });
      }
    }
  }

  return (
    <form
      onSubmit={handleOk}
      noValidate
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      className="fixed z-50 w-76 bg-white rounded-2xl shadow-2xl overflow-hidden text-slate-900 select-none"
    >
      {/* Draggable Header */}
      <div
        onMouseDown={e =>
          setDragging({ startX: e.clientX, startY: e.clientY, ox: pos.x, oy: pos.y })
        }
        className="px-4 py-2 bg-slate-100 flex items-center justify-between cursor-move"
      >
        <div className="flex items-center gap-1.5">
          <Move className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-sm font-extrabold text-[#d97706]">Edit/Create Pad</span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="p-0.5 rounded hover:bg-slate-200 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3.5 space-y-2.5 text-xs">
        {/* Live Exact Pad Preview */}
        <div className="h-24 rounded-xl bg-[#0f2e1c] flex flex-col items-center justify-center relative overflow-hidden">
          <svg width="150" height="80" viewBox="-75 -40 150 80">
            {isRound ? (
              <circle cx={0} cy={0} r={drawW / 2} fill="#dc2626" />
            ) : isChamfer ? (
              <path
                transform="scale(1.14)"
                d={`M ${-drawW / 2 + chPx} ${-drawH / 2} L ${drawW / 2 - chPx} ${-drawH / 2} L ${drawW / 2} ${
                  -drawH / 2 + chPx
                } L ${drawW / 2} ${drawH / 2 - chPx} L ${drawW / 2 - chPx} ${drawH / 2} L ${-drawW / 2 + chPx} ${
                  drawH / 2
                } L ${-drawW / 2} ${drawH / 2 - chPx} L ${-drawW / 2} ${-drawH / 2 + chPx} Z`}
                fill="#dc2626"
              />
            ) : isSlot ? (
              <rect
                x={-drawW / 2}
                y={-drawH / 2}
                width={drawW}
                height={drawH}
                rx={Math.min(drawW, drawH) / 2}
                fill="#dc2626"
              />
            ) : (
              <rect
                x={-drawW / 2}
                y={-drawH / 2}
                width={drawW}
                height={drawH}
                rx={rxPx}
                ry={rxPx}
                fill="#dc2626"
              />
            )}
            {(isTht || (isRound && drillRadiusMm > 0)) &&
              (isSlot ? (
                <g>
                  <rect
                    x={-drawSlotHoleLen / 2}
                    y={-drawDrillH / 2}
                    width={drawSlotHoleLen}
                    height={drawDrillH}
                    rx={drawDrillH / 2}
                    ry={drawDrillH / 2}
                    fill="#070b14"
                    stroke="#1e293b"
                    strokeWidth={1.6}
                  />
                  <rect
                    x={-drawSlotHoleLen / 2 + 1.2}
                    y={-drawDrillH / 2 + 1.2}
                    width={Math.max(2, drawSlotHoleLen - 2.4)}
                    height={Math.max(1.5, drawDrillH - 2.4)}
                    rx={Math.max(0.75, drawDrillH / 2 - 1.2)}
                    ry={Math.max(0.75, drawDrillH / 2 - 1.2)}
                    fill="#03050a"
                  />
                </g>
              ) : (
                <circle
                  cx={0}
                  cy={0}
                  r={drawDrillR}
                  fill="#070b14"
                  stroke="#1e293b"
                  strokeWidth={1.2}
                />
              ))}
            {previewStitches.map((pt, idx) => (
              <g key={`st-${idx}`} transform={`translate(${pt.x}, ${pt.y})`}>
                <circle r={2.2} fill="#facc15" />
                <circle r={1.1} fill="#0b1120" />
              </g>
            ))}
          </svg>
          <span className="absolute bottom-1 right-2 text-[9px] font-mono text-emerald-200/80">
            {isOblongFromRect ? 'Oblong pad (50% stadium)' : isChamfer ? 'Octagonal chamfered pad' : defaultTitle}
          </span>
        </div>

        <div>
          <input
            type="text"
            value={name}
            onChange={e => {
              setName(e.target.value);
              if (e.target.value.trim()) setNameError(null);
            }}
            placeholder="Enter pad name (required)"
            className={`w-full px-2.5 py-1.5 border rounded-md font-semibold text-xs ${
              nameError ? 'border-red-500 bg-red-50' : 'border-slate-400'
            }`}
          />
          {nameError && (
            <p className="mt-1 text-[11px] font-semibold text-red-600">{nameError}</p>
          )}
        </div>

        {isRound ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">Outer Radius (mm):</label>
              <input
                type="number"
                step="0.05"
                min="0.1"
                value={outerRadiusMm}
                onChange={e => setOuterRadiusMm(Number(e.target.value) || 0.8)}
                className="w-24 px-2 py-1 border border-slate-500 rounded font-mono text-xs"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">
                {isTht ? 'Drill Radius (mm):' : 'Inner Radius (mm):'}
              </label>
              <input
                type="number"
                step="0.05"
                min="0"
                value={drillRadiusMm}
                onChange={e => setDrillRadiusMm(Number(e.target.value) || 0)}
                className="w-24 px-2 py-1 border border-slate-500 rounded font-mono text-xs"
              />
            </div>
          </>
        ) : isSlot ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">Slot Length (mm):</label>
              <input
                type="number"
                step="0.1"
                min="0.6"
                value={lengthMm}
                onChange={e => setLengthMm(Number(e.target.value) || 2.8)}
                className="w-24 px-2 py-1 border border-slate-500 rounded font-mono text-xs"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">Copper Radius (mm):</label>
              <input
                type="number"
                step="0.05"
                min="0.2"
                value={slotRadiusMm}
                onChange={e => setSlotRadiusMm(Number(e.target.value) || 0.75)}
                className="w-24 px-2 py-1 border border-slate-500 rounded font-mono text-xs"
              />
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-300">
              <label className="font-semibold text-slate-700">Slot Drill Radius (mm):</label>
              <input
                type="number"
                step="0.05"
                min="0.1"
                value={drillRadiusMm}
                onChange={e => setDrillRadiusMm(Number(e.target.value) || 0.4)}
                className="w-24 px-2 py-1 border border-slate-500 rounded font-mono text-xs"
              />
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">Length (mm):</label>
              <input
                type="number"
                step="0.1"
                min="0.2"
                value={lengthMm}
                onChange={e => setLengthMm(Number(e.target.value) || 1.5)}
                className="w-24 px-2 py-1 border border-slate-500 rounded font-mono text-xs"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">Breadth (mm):</label>
              <input
                type="number"
                step="0.1"
                min="0.2"
                value={breadthMm}
                onChange={e => setBreadthMm(Number(e.target.value) || 1.0)}
                className="w-24 px-2 py-1 border border-slate-500 rounded font-mono text-xs"
              />
            </div>
            {isChamfer ? (
              <div className="flex items-center justify-between gap-2">
                <label className="font-semibold text-slate-700">Chamfer (%):</label>
                <input
                  type="number"
                  step="0.1"
                  min="29.3"
                  max="29.3"
                  value={29.3}
                  disabled
                  title="Regular equal-sided octagon"
                  className="w-24 px-2 py-1 border border-slate-300 bg-slate-100 rounded font-mono text-xs text-slate-500"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-semibold text-slate-700">Radius (%):</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="50"
                    value={radiusPct}
                    onChange={e => setRadiusPct(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                    className="w-24 px-2 py-1 border border-slate-500 rounded font-mono text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextPct = radiusPct >= 50 ? 10 : 50;
                    setRadiusPct(nextPct);
                    if (nextPct === 50 && Math.abs(lengthMm - breadthMm) < 0.2) {
                      setLengthMm(Number((breadthMm * 1.6).toFixed(2)));
                    }
                  }}
                  className={`w-full py-1 rounded text-[11px] font-bold border transition cursor-pointer ${
                    isOblongFromRect
                      ? 'bg-amber-100 border-amber-500 text-amber-900'
                      : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {isOblongFromRect ? 'Oblong Mode Active (50%)' : 'Convert Square → Oblong (50%)'}
                </button>
              </div>
            )}
            {isTht && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-300">
                <label className="font-semibold text-slate-700">Drill Radius (mm):</label>
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  value={drillRadiusMm}
                  onChange={e => setDrillRadiusMm(Number(e.target.value) || 0.4)}
                  className="w-24 px-2 py-1 border border-slate-500 rounded font-mono text-xs"
                />
              </div>
            )}
          </>
        )}

        {/* Add stitches checkbox + count stepper input (only enabled for THT Round & THT Slot) */}
        <div
          className={`pt-2 border-t border-slate-200 space-y-1.5 ${
            !canStitch ? 'opacity-50' : ''
          }`}
        >
          <label
            className={`flex items-center gap-2 font-semibold text-slate-800 ${
              canStitch ? 'cursor-pointer' : 'cursor-not-allowed'
            }`}
          >
            <input
              type="checkbox"
              disabled={!canStitch}
              checked={canStitch && addStitches}
              onChange={e => {
                if (!canStitch) return;
                const checked = e.target.checked;
                setAddStitches(checked);
                if (checked && (!stitchCount || stitchCount < 1)) {
                  setStitchCount(defaultStitchCount);
                }
              }}
              className="w-4 h-4 accent-[#2563eb] rounded disabled:cursor-not-allowed"
            />
            <span>Add stitches</span>
          </label>
          <div className="flex items-center border border-slate-400 rounded-md overflow-hidden bg-white">
            <input
              type="number"
              min={1}
              max={64}
              disabled={!canStitch || !addStitches}
              value={stitchCount}
              onChange={e =>
                setStitchCount(Math.max(1, Math.min(64, Math.round(Number(e.target.value) || defaultStitchCount))))
              }
              className="w-full px-2.5 py-1 font-mono text-xs focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
            />
            <div className="flex flex-col border-l border-slate-300 bg-slate-50">
              <button
                type="button"
                disabled={!canStitch || !addStitches}
                onClick={() => setStitchCount(c => Math.min(64, (c || defaultStitchCount) + 1))}
                title="Increase stitches"
                className="px-2 py-0.5 text-[9px] leading-none font-bold hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                ▲
              </button>
              <button
                type="button"
                disabled={!canStitch || !addStitches}
                onClick={() => setStitchCount(c => Math.max(1, (c || defaultStitchCount) - 1))}
                title="Decrease stitches"
                className="px-2 py-0.5 text-[9px] leading-none font-bold border-t border-slate-300 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                ▼
              </button>
            </div>
          </div>
          {canStitch && addStitches && (
            <div className="text-[10px] text-slate-500 font-mono">
              Midpoint ring Ø:{' '}
              {(isThtRound
                ? (drillRadiusMm * 2 + outerRadiusMm * 2) / 2
                : (drillRadiusMm * 2 + slotRadiusMm * 2) / 2
              ).toFixed(2)}{' '}
              mm ({stitchCount} stitches)
            </div>
          )}
        </div>

        {/* Delete button right after Add stitches */}
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="w-full py-1.5 rounded-lg border border-red-400 text-red-600 hover:bg-red-50 text-xs font-bold cursor-pointer"
          >
            Delete
          </button>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-1.5 rounded-lg border border-slate-500 bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 py-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-xs font-bold text-white cursor-pointer"
          >
            OK
          </button>
        </div>
      </div>
    </form>
  );
};

interface TraceActionDialogProps {
  trace: {
    id: string;
    widthMm: number;
    layer: PcbLayerId;
    exposed?: boolean;
    netName: string;
  } | null;
  position: { x: number; y: number } | null;
  availableSizes: number[];
  copperLayers: PcbLayerConfig[];
  selectedCount?: number;
  delayLineActive?: boolean;
  delayTargetLengthMm?: number | null;
  pushModeActive?: boolean;
  multiRouteActive?: boolean;
  multiRouteCount?: number;
  onClose: () => void;
  onStartDrag: (traceId: string) => void;
  onChangeSize: (traceId: string, widthMm: number) => void;
  onChangeLayer: (traceId: string, layer: PcbLayerId) => void;
  onToggleExposed: (traceId: string) => void;
  onToggleDelayLine?: (traceId: string) => void;
  onTogglePushMode?: () => void;
  onToggleMultiRoute?: () => void;
  onDelete: (traceId: string) => void;
}

export const TraceActionDialog: React.FC<TraceActionDialogProps> = ({
  trace,
  position,
  availableSizes,
  copperLayers,
  selectedCount = 1,
  delayLineActive = false,
  delayTargetLengthMm = null,
  pushModeActive = false,
  multiRouteActive = false,
  multiRouteCount = 0,
  onClose,
  onStartDrag,
  onChangeSize,
  onChangeLayer,
  onToggleExposed,
  onToggleDelayLine,
  onTogglePushMode,
  onToggleMultiRoute,
  onDelete,
}) => {
  if (!trace || !position) return null;

  const canDragSingle = selectedCount <= 1;
  const safeLeft = Math.min(typeof window !== 'undefined' ? window.innerWidth - 270 : 900, Math.max(12, position.x + 10));
  const safeTop = Math.min(typeof window !== 'undefined' ? window.innerHeight - 440 : 460, Math.max(56, position.y - 20));
  const sizeOptions = Array.from(new Set([...availableSizes, trace.widthMm])).sort((a, b) => a - b);

  return (
    <div
      style={{ left: `${safeLeft}px`, top: `${safeTop}px` }}
      onClick={e => e.stopPropagation()}
      className="fixed z-50 w-60 bg-white border-2 border-[#1e3a8a] rounded-2xl shadow-2xl overflow-hidden text-xs text-slate-900 select-none"
    >
      <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between">
        <span className="font-bold truncate">
          Trace ({trace.netName || 'NET'})
          {selectedCount > 1 ? ` · ${selectedCount} selected` : ''}
        </span>
        <button type="button" onClick={onClose} className="p-0.5 hover:bg-white/20 rounded cursor-pointer">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-2.5 space-y-1.5">
        <button
          type="button"
          disabled={!canDragSingle}
          onClick={() => canDragSingle && onStartDrag(trace.id)}
          title={canDragSingle ? 'Drag and move trace segments/corners' : 'Select only one trace to drag and move'}
          className={`w-full px-2.5 py-1.5 rounded-lg border font-bold flex items-center gap-2 ${
            canDragSingle
              ? 'bg-sky-50 hover:bg-sky-100 border-sky-300 text-slate-900 cursor-pointer'
              : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
          }`}
        >
          <Move className="w-3.5 h-3.5" />
          <span>Drag and move</span>
        </button>

        <div className="space-y-0.5">
          <label className="block text-[11px] font-semibold text-slate-600 px-0.5">Change trace size</label>
          <select
            value={trace.widthMm}
            onChange={e => onChangeSize(trace.id, Number(e.target.value))}
            className="w-full px-2 py-1 border border-slate-400 rounded bg-white font-mono text-xs cursor-pointer"
          >
            {sizeOptions.map(sz => (
              <option key={sz} value={sz}>
                {sz}mm
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => onToggleDelayLine?.(trace.id)}
          className={`w-full px-2.5 py-1.5 rounded-lg border font-semibold flex items-center justify-between cursor-pointer ${
            delayLineActive
              ? 'bg-indigo-100 border-indigo-500 text-indigo-950'
              : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
          }`}
        >
          <span>Same length/ delay</span>
          <span className="text-[10px] font-mono">
            {delayLineActive && delayTargetLengthMm ? `${delayTargetLengthMm.toFixed(1)}mm` : delayLineActive ? 'ON' : 'OFF'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onTogglePushMode?.()}
          className={`w-full px-2.5 py-1.5 rounded-lg border font-semibold flex items-center justify-between cursor-pointer ${
            pushModeActive
              ? 'bg-emerald-100 border-emerald-500 text-emerald-950'
              : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
          }`}
        >
          <span>Apply push mode</span>
          <span className="text-[10px] font-mono">{pushModeActive ? 'ON' : 'OFF'}</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleMultiRoute?.()}
          className={`w-full px-2.5 py-1.5 rounded-lg border font-semibold flex items-center justify-between cursor-pointer ${
            multiRouteActive
              ? 'bg-cyan-100 border-cyan-500 text-cyan-950'
              : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
          }`}
        >
          <span>Multiple trace route</span>
          <span className="text-[10px] font-mono">
            {multiRouteActive ? `${Math.max(1, multiRouteCount)}/8` : 'MAX 8'}
          </span>
        </button>

        <div className="space-y-0.5 pt-0.5 border-t border-slate-200">
          <label className="block text-[11px] font-semibold text-slate-600 flex items-center gap-1 px-0.5">
            <Layers className="w-3 h-3" />
            <span>Change layer</span>
          </label>
          <select
            value={trace.layer}
            onChange={e => onChangeLayer(trace.id, e.target.value as PcbLayerId)}
            className="w-full px-2 py-1 border border-slate-400 rounded bg-white text-xs cursor-pointer"
          >
            {copperLayers.map(layer => (
              <option key={layer.id} value={layer.id}>
                {layer.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => onToggleExposed(trace.id)}
          className={`w-full px-2.5 py-1.5 rounded-lg border font-semibold flex items-center justify-between cursor-pointer ${
            trace.exposed
              ? 'bg-amber-100 border-amber-500 text-amber-900'
              : 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <Eye className="w-3.5 h-3.5" />
            <span>Expose trace</span>
          </span>
          <span className="text-[10px] font-mono">
            {trace.exposed ? 'EXPOSED' : 'COVERED'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onDelete(trace.id)}
          className="w-full px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-300 text-red-600 font-bold flex items-center gap-2 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );
};

export interface ConstructionShapeResult {
  lengthMm: number;
  breadthMm: number;
  radiusMm: number;
  borderSizePx: number;
  application: 'non_solid' | 'solid';
  graphicType: 'silkscreen' | 'copper';
  layer: 'top' | 'bottom';
  mirrorX: boolean;
  mirrorY: boolean;
}

interface BoardOutlineDimensionModalProps {
  isOpen: boolean;
  kind: 'rect' | 'circle' | 'arc';
  scope?: 'schematic' | 'pcb';
  unitLabel?: string;
  initialLengthMm: number;
  initialBreadthMm: number;
  initialRadiusMm: number;
  initialBorderSizePx?: number;
  initialApplication?: 'non_solid' | 'solid';
  initialGraphicType?: 'silkscreen' | 'copper';
  initialLayer?: 'top' | 'bottom';
  initialMirrorX?: boolean;
  initialMirrorY?: boolean;
  onCancel: () => void;
  onDelete?: () => void;
  onConfirm: (vals: ConstructionShapeResult) => void;
}

export const BoardOutlineDimensionModal: React.FC<BoardOutlineDimensionModalProps> = ({
  isOpen,
  kind,
  scope = 'pcb',
  unitLabel = 'mm',
  initialLengthMm,
  initialBreadthMm,
  initialRadiusMm,
  initialBorderSizePx = 8,
  initialApplication = 'non_solid',
  initialGraphicType = 'silkscreen',
  initialLayer = 'top',
  initialMirrorX = false,
  initialMirrorY = false,
  onCancel,
  onDelete,
  onConfirm,
}) => {
  const [lengthMm, setLengthMm] = useState(initialLengthMm);
  const [breadthMm, setBreadthMm] = useState(initialBreadthMm);
  const [radiusMm, setRadiusMm] = useState(initialRadiusMm);
  const [borderSizePx, setBorderSizePx] = useState(initialBorderSizePx);
  const [application, setApplication] = useState<'non_solid' | 'solid'>(initialApplication);
  const [graphicType, setGraphicType] = useState<'silkscreen' | 'copper'>(initialGraphicType);
  const [layer, setLayer] = useState<'top' | 'bottom'>(initialLayer);
  const [mirrorX, setMirrorX] = useState(initialMirrorX);
  const [mirrorY, setMirrorY] = useState(initialMirrorY);

  useEffect(() => {
    if (!isOpen) return;
    setLengthMm(Number(initialLengthMm.toFixed(2)));
    setBreadthMm(Number(initialBreadthMm.toFixed(2)));
    setRadiusMm(Number(initialRadiusMm.toFixed(2)));
    setBorderSizePx(Math.max(1, Math.round(initialBorderSizePx || 8)));
    setApplication(initialApplication || 'non_solid');
    setGraphicType(initialGraphicType || 'silkscreen');
    setLayer(initialLayer === 'bottom' ? 'bottom' : 'top');
    setMirrorX(Boolean(initialMirrorX));
    setMirrorY(Boolean(initialMirrorY));
  }, [
    isOpen,
    kind,
    initialLengthMm,
    initialBreadthMm,
    initialRadiusMm,
    initialBorderSizePx,
    initialApplication,
    initialGraphicType,
    initialLayer,
    initialMirrorX,
    initialMirrorY,
  ]);

  if (!isOpen) return null;
  const isSchematic = scope === 'schematic';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form
        onSubmit={e => {
          e.preventDefault();
          onConfirm({
            lengthMm: Math.max(2, lengthMm || 15),
            breadthMm: Math.max(2, breadthMm || 10),
            radiusMm: Math.max(kind === 'rect' ? 0 : 1, radiusMm || 3),
            borderSizePx: Math.max(1, Math.min(48, borderSizePx || 8)),
            application,
            graphicType,
            layer,
            mirrorX,
            mirrorY,
          });
        }}
        className="w-full max-w-[270px] bg-white border border-slate-500 rounded-[22px] shadow-2xl px-5 py-4 text-slate-900 select-none"
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[15px] font-extrabold text-slate-950 tracking-tight">Drag and move</h3>
          <button type="button" onClick={onCancel} className="p-0.5 rounded hover:bg-slate-100 cursor-pointer">
            <X className="w-3.5 h-3.5 text-slate-500" />
          </button>
        </div>

        <div className="space-y-2.5 text-[11px]">
          {kind === 'rect' ? (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">Length:</label>
                  <div className="flex items-center border border-slate-400 rounded-lg px-2 py-1 bg-white">
                    <input
                      type="number"
                      step="0.5"
                      min="2"
                      value={lengthMm}
                      onChange={e => setLengthMm(Number(e.target.value) || 15)}
                      autoFocus
                      className="w-full text-[11.5px] font-medium focus:outline-none"
                    />
                    <span className="text-[10px] text-slate-500 ml-1">{unitLabel}</span>
                  </div>
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">Breadth:</label>
                  <div className="flex items-center border border-slate-400 rounded-lg px-2 py-1 bg-white">
                    <input
                      type="number"
                      step="0.5"
                      min="2"
                      value={breadthMm}
                      onChange={e => setBreadthMm(Number(e.target.value) || 10)}
                      className="w-full text-[11.5px] font-medium focus:outline-none"
                    />
                    <span className="text-[10px] text-slate-500 ml-1">{unitLabel}</span>
                  </div>
                </div>
              </div>
              <div className="w-1/2 pr-1.5">
                <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">Radius:</label>
                <div className="flex items-center border border-slate-400 rounded-lg px-2 py-1 bg-white">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max={Math.min(lengthMm, breadthMm) / 2}
                    value={radiusMm}
                    onChange={e => setRadiusMm(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full text-[11.5px] font-medium focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-500 ml-1">{unitLabel}</span>
                </div>
              </div>
            </>
          ) : (
            <div className="w-2/3">
              <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">Radius:</label>
              <div className="flex items-center border border-slate-400 rounded-lg px-2 py-1 bg-white">
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={radiusMm}
                  onChange={e => setRadiusMm(Math.max(1, Number(e.target.value) || 10))}
                  autoFocus
                  className="w-full text-[11.5px] font-medium focus:outline-none"
                />
                <span className="text-[10px] text-slate-500 ml-1">{unitLabel}</span>
              </div>
            </div>
          )}

          <div className="border-t border-slate-400 my-2" />

          <div className="w-1/2 pr-1.5">
            <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">Border size:</label>
            <div className="flex items-center border border-slate-400 rounded-lg px-2 py-1 bg-white">
              <input
                type="number"
                step="1"
                min="1"
                max="48"
                value={borderSizePx}
                onChange={e => setBorderSizePx(Math.max(1, Number(e.target.value) || 8))}
                className="w-full text-[11.5px] font-medium focus:outline-none"
              />
              <span className="text-[10px] text-slate-500 ml-1">px</span>
            </div>
          </div>

          <div className={isSchematic ? 'opacity-40 pointer-events-none space-y-2' : 'space-y-2'}>
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">Application :</label>
              <select
                disabled={isSchematic}
                value={application}
                onChange={e => setApplication(e.target.value as 'non_solid' | 'solid')}
                className="w-full border border-slate-400 rounded-lg px-2.5 py-1.5 text-[11.5px] bg-white"
              >
                <option value="non_solid">Non-solid</option>
                <option value="solid">Solid</option>
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">Choose type:</label>
              <select
                disabled={isSchematic}
                value={graphicType}
                onChange={e => setGraphicType(e.target.value as 'silkscreen' | 'copper')}
                className="w-full border border-slate-400 rounded-lg px-2.5 py-1.5 text-[11.5px] bg-white"
              >
                <option value="silkscreen">Silkscreen</option>
                <option value="copper">Copper layer</option>
              </select>
            </div>

            {/* Mirror sideways & Mirror top-bottom toggles before layer selection */}
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                disabled={isSchematic}
                onClick={() => setMirrorX(m => !m)}
                title="Mirror sideways (click again to reverse)"
                className={`flex-1 py-1 px-2 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${
                  mirrorX
                    ? 'bg-sky-100 border-sky-600 text-sky-900'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                ⇄ Mirror X
              </button>
              <button
                type="button"
                disabled={isSchematic}
                onClick={() => setMirrorY(m => !m)}
                title="Mirror top-bottom (click again to reverse)"
                className={`flex-1 py-1 px-2 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${
                  mirrorY
                    ? 'bg-sky-100 border-sky-600 text-sky-900'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                ⇅ Mirror Y
              </button>
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">Select layer:</label>
              <select
                disabled={isSchematic}
                value={layer}
                onChange={e => setLayer(e.target.value as 'top' | 'bottom')}
                className="w-full border border-slate-400 rounded-lg px-2.5 py-1.5 text-[11.5px] bg-white"
              >
                <option value="top">Top layer</option>
                <option value="bottom">Bottom layer</option>
              </select>
            </div>
          </div>

          <div className="pt-1">
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="text-[#ef4444] hover:text-red-700 text-[12px] font-semibold px-0.5 py-0.5 mb-2 cursor-pointer"
              >
                Delete
              </button>
            )}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={onCancel}
                className="flex-1 py-1.5 rounded-lg border border-slate-400 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-1.5 rounded-lg bg-[#2e63b8] hover:bg-[#24519a] text-white text-[12px] font-bold cursor-pointer shadow-xs"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

interface NetTieDialogProps {
  isOpen: boolean;
  initialName: string;
  onCancel: () => void;
  onConfirm: (netName: string) => void;
}

export const NetTieDialog: React.FC<NetTieDialogProps> = ({
  isOpen,
  initialName,
  onCancel,
  onConfirm,
}) => {
  const [label, setLabel] = useState(initialName || 'NET_A');

  useEffect(() => {
    if (isOpen) {
      setLabel(initialName || 'NET_A');
    }
  }, [isOpen, initialName]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <form
        onSubmit={e => {
          e.preventDefault();
          onConfirm((label || 'NET_A').trim());
        }}
        className="w-full max-w-xs bg-white border-2 border-[#1e3a8a] rounded-xl shadow-2xl overflow-hidden text-slate-900"
      >
        <div className="px-4 py-2.5 bg-slate-900 text-white text-xs font-bold flex items-center justify-between">
          <span>Net Tie Name</span>
          <button type="button" onClick={onCancel} className="p-0.5 hover:bg-white/20 rounded cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-2 text-xs">
          <label className="block font-bold text-slate-700">
            Enter Net Tie name (matching names connect virtually):
          </label>
          <input
            type="text"
            value={label}
            onChange={e => setLabel(e.target.value)}
            placeholder="e.g. SDA, CLK, +3V3"
            autoFocus
            className="w-full px-3 py-1.5 border border-slate-400 rounded font-mono text-sm"
          />
        </div>

        <div className="px-4 py-2.5 bg-slate-100 border-t flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 border border-slate-300 rounded bg-white text-xs font-bold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
          >
            Apply
          </button>
        </div>
      </form>
    </div>
  );
};

export interface ZonePlaneResult {
  layer: PcbLayerId;
  netName: string;
  application: 'zone' | 'remover';
  clearanceMm: number;
  applyStitches: boolean;
  stitchPitchMm: number;
  stitchStyle: 'square' | 'staggered';
}

interface ZoneNetDialogProps {
  isOpen: boolean;
  nets: string[];
  copperLayers: Array<{ id: PcbLayerId; name: string; color: string }>;
  existingZoneLayers?: PcbLayerId[];
  isEditingExisting?: boolean;
  initialLayer?: PcbLayerId;
  initialNetName?: string;
  initialApplication?: 'zone' | 'remover';
  initialClearanceMm?: number;
  initialApplyStitches?: boolean;
  initialStitchPitchMm?: number;
  initialStitchStyle?: 'square' | 'staggered';
  onCancel: () => void;
  onDelete?: () => void;
  onConfirm: (result: ZonePlaneResult) => void;
}

export const ZoneNetDialog: React.FC<ZoneNetDialogProps> = ({
  isOpen,
  nets,
  copperLayers,
  existingZoneLayers = [],
  isEditingExisting = false,
  initialLayer,
  initialNetName,
  initialApplication = 'zone',
  initialClearanceMm = 0.2,
  initialApplyStitches = false,
  initialStitchPitchMm = 3,
  initialStitchStyle = 'square',
  onCancel,
  onDelete,
  onConfirm,
}) => {
  const defaultLayer = initialLayer || copperLayers[0]?.id || 'top';
  const defaultNet = initialNetName || nets.find(n => n.toUpperCase() === 'GND') || 'GND';
  const [layer, setLayer] = useState<PcbLayerId>(defaultLayer);
  const [netName, setNetName] = useState(defaultNet);
  const [application, setApplication] = useState<'zone' | 'remover'>(initialApplication);
  const [clearanceMm, setClearanceMm] = useState(initialClearanceMm);
  const [applyStitches, setApplyStitches] = useState(initialApplyStitches);
  const [stitchPitchMm, setStitchPitchMm] = useState(initialStitchPitchMm);
  const [stitchStyle, setStitchStyle] = useState<'square' | 'staggered'>(initialStitchStyle);

  useEffect(() => {
    if (!isOpen) return;
    setLayer(initialLayer || copperLayers[0]?.id || 'top');
    setNetName(initialNetName || nets.find(n => n.toUpperCase() === 'GND') || 'GND');
    setApplication(initialApplication || 'zone');
    setClearanceMm(initialClearanceMm ?? 0.2);
    setApplyStitches(Boolean(initialApplyStitches));
    setStitchPitchMm(initialStitchPitchMm ?? 3);
    setStitchStyle(initialStitchStyle || 'square');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isOpen,
    initialLayer,
    initialNetName,
    initialApplication,
    initialClearanceMm,
    initialApplyStitches,
    initialStitchPitchMm,
    initialStitchStyle,
  ]);

  if (!isOpen) return null;

  const canUseRemover = existingZoneLayers.includes(layer) || initialApplication === 'remover';
  const netOptions = Array.from(new Set(['GND', ...nets]));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <form
        onSubmit={e => {
          e.preventDefault();
          onConfirm({
            layer,
            netName: netName || 'GND',
            application: canUseRemover ? application : 'zone',
            clearanceMm: Math.max(0.05, clearanceMm || 0.2),
            applyStitches,
            stitchPitchMm: Math.max(0.8, stitchPitchMm || 3),
            stitchStyle,
          });
        }}
        className="w-full max-w-[490px] bg-white border border-slate-500 rounded-2xl shadow-2xl overflow-hidden text-slate-900 select-none"
      >
        <div className="px-5 py-2.5 border-b border-slate-400 flex items-center justify-between">
          <h3 className="text-[15px] font-extrabold text-[#b45309]">Zonal Plane Management</h3>
          <button type="button" onClick={onCancel} className="p-0.5 rounded hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-6 text-[11.5px]">
          {/* Left column */}
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                Select Layer to apply:
              </label>
              <select
                value={layer}
                onChange={e => {
                  const nextLayer = e.target.value as PcbLayerId;
                  setLayer(nextLayer);
                  if (!existingZoneLayers.includes(nextLayer) && application === 'remover') {
                    setApplication('zone');
                  }
                }}
                className="w-full border border-slate-400 rounded-lg px-2.5 py-1.5 bg-white"
              >
                {copperLayers.map(l => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                Choose net class:
              </label>
              <select
                value={netName}
                onChange={e => setNetName(e.target.value)}
                disabled={application === 'remover'}
                className="w-full border border-slate-400 rounded-lg px-2.5 py-1.5 bg-white disabled:opacity-45"
              >
                {netOptions.map(n => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                Application:
              </label>
              <select
                value={application}
                onChange={e => setApplication(e.target.value as 'zone' | 'remover')}
                className="w-full border border-slate-400 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="zone">Zonal plane</option>
                <option value="remover" disabled={!canUseRemover}>
                  Remover {!canUseRemover ? '(no plane on layer)' : ''}
                </option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                Zonal clearance:
              </label>
              <input
                type="number"
                step="0.05"
                min="0.05"
                max="5"
                value={clearanceMm}
                onChange={e => setClearanceMm(Math.max(0.05, Number(e.target.value) || 0.2))}
                className="w-full border border-slate-400 rounded-lg px-2.5 py-1.5 bg-white"
              />
            </div>

            {isEditingExisting && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="text-[#ef4444] hover:text-red-700 font-semibold text-[12px] pt-1 cursor-pointer"
              >
                Delete
              </button>
            )}
          </div>

          {/* Right column: Stitch vias */}
          <div className="flex flex-col justify-between space-y-3">
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-[11.5px] font-semibold text-slate-900 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={applyStitches}
                  disabled={application === 'remover'}
                  onChange={e => setApplyStitches(e.target.checked)}
                  className="w-4 h-4 accent-[#2e63b8] rounded cursor-pointer"
                />
                <span>Apply stitches (optional, 3mm clear):</span>
              </label>

              <div className={!applyStitches || application === 'remover' ? 'opacity-40 pointer-events-none space-y-3' : 'space-y-3'}>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                    Enter pitch:
                  </label>
                  <div className="flex items-center border border-slate-400 rounded-lg px-2.5 py-1.5 bg-white">
                    <input
                      type="number"
                      step="0.5"
                      min="0.8"
                      max="25"
                      value={stitchPitchMm}
                      onChange={e => setStitchPitchMm(Math.max(0.8, Number(e.target.value) || 3))}
                      className="w-full focus:outline-none"
                    />
                    <span className="text-[10.5px] text-slate-500 ml-1">mm</span>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-slate-800 mb-1.5">
                    Choose pitch style:
                  </div>
                  <div className="flex items-center gap-3">
                    {/* Square Grid */}
                    <button
                      type="button"
                      onClick={() => setStitchStyle('square')}
                      title="Square Grid Stitch"
                      className={`w-[74px] h-[54px] rounded-xl border-2 flex items-center justify-center cursor-pointer transition ${
                        stitchStyle === 'square'
                          ? 'border-[#2e63b8] bg-sky-50'
                          : 'border-slate-500 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <svg width="56" height="36" viewBox="0 0 56 36">
                        {[7, 21, 35, 49].map(cx =>
                          [7, 18, 29].map(cy => (
                            <circle key={`sq-${cx}-${cy}`} cx={cx} cy={cy} r="2.2" fill="none" stroke="#1e293b" strokeWidth="1.2" />
                          ))
                        )}
                      </svg>
                    </button>

                    {/* Staggered / Midpoint Grid */}
                    <button
                      type="button"
                      onClick={() => setStitchStyle('staggered')}
                      title="Staggered Midpoint Stitch"
                      className={`w-[74px] h-[54px] rounded-xl border-2 flex items-center justify-center cursor-pointer transition ${
                        stitchStyle === 'staggered'
                          ? 'border-[#2e63b8] bg-sky-50'
                          : 'border-slate-500 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <svg width="56" height="36" viewBox="0 0 56 36">
                        {[7, 21, 35, 49].map(cx =>
                          [7, 29].map(cy => (
                            <circle key={`st1-${cx}-${cy}`} cx={cx} cy={cy} r="2.2" fill="none" stroke="#1e293b" strokeWidth="1.2" />
                          ))
                        )}
                        {[14, 28, 42].map(cx => (
                          <circle key={`st2-${cx}`} cx={cx} cy={18} r="2.2" fill="none" stroke="#1e293b" strokeWidth="1.2" />
                        ))}
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-5 py-1.5 rounded-lg border border-slate-400 bg-white hover:bg-slate-50 text-[12px] font-medium text-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-1.5 rounded-lg bg-[#2e63b8] hover:bg-[#24519a] text-white text-[12px] font-bold cursor-pointer shadow-xs"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

interface CustomTraceWidthModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: (widthMm: number) => void;
}

export const CustomTraceWidthModal: React.FC<CustomTraceWidthModalProps> = ({
  isOpen,
  onCancel,
  onConfirm,
}) => {
  const [val, setVal] = useState('0.6');
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <form
        onSubmit={e => {
          e.preventDefault();
          const parsed = Math.max(0.08, Math.min(10, parseFloat(val) || 0.35));
          onConfirm(parsed);
        }}
        className="w-full max-w-xs bg-white border-2 border-[#1e3a8a] rounded-xl shadow-2xl overflow-hidden text-slate-900"
      >
        <div className="px-4 py-2.5 bg-slate-900 text-white text-xs font-bold">
          Customize Trace Size
        </div>
        <div className="p-4 space-y-2 text-xs">
          <label className="block font-bold text-slate-700">Enter trace width (mm):</label>
          <input
            type="number"
            step="0.05"
            min="0.08"
            max="10"
            value={val}
            onChange={e => setVal(e.target.value)}
            autoFocus
            className="w-full px-3 py-1.5 border border-slate-400 rounded font-mono text-sm"
          />
        </div>
        <div className="px-4 py-2.5 bg-slate-100 border-t flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 border border-slate-300 rounded bg-white text-xs font-bold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded bg-blue-600 text-white text-xs font-bold cursor-pointer"
          >
            Ok
          </button>
        </div>
      </form>
    </div>
  );
};

export interface ViaStylePresetOption {
  name: string;
  outerMm: number;
  drillMm: number;
  note?: string;
}

interface ViaStyleDialogProps {
  isOpen: boolean;
  selectedCount: number;
  initialOuterMm: number;
  initialDrillMm: number;
  copperLayers?: Array<{ id: PcbLayerId; name: string; color: string }>;
  initialLayers?: PcbLayerId[];
  presets: ViaStylePresetOption[];
  onCancel: () => void;
  onDelete?: () => void;
  onApply: (style: {
    name: string;
    outerMm: number;
    drillMm: number;
    layers: PcbLayerId[];
    startLayer: PcbLayerId;
    endLayer: PcbLayerId;
  }) => void;
}

export const ViaStyleDialog: React.FC<ViaStyleDialogProps> = ({
  isOpen,
  selectedCount,
  initialOuterMm,
  initialDrillMm,
  copperLayers = [
    { id: 'top', name: 'Top Layer', color: '#dc2626' },
    { id: 'bottom', name: 'Bottom Layer', color: '#2563eb' },
  ],
  initialLayers,
  presets,
  onCancel,
  onDelete,
  onApply,
}) => {
  const [drillMm, setDrillMm] = useState(initialDrillMm || 0.4);
  const [showLayerPanel, setShowLayerPanel] = useState(false);
  const [selectedLayers, setSelectedLayers] = useState<PcbLayerId[]>([]);
  const [draftLayers, setDraftLayers] = useState<PcbLayerId[]>([]);

  // Order copper layers strictly top -> inner1..innerN -> bottom
  const orderedLayers = React.useMemo(() => {
    const rank = (id: PcbLayerId) => {
      if (id === 'top') return 0;
      if (id === 'bottom') return 999;
      if (id.startsWith('inner')) return Number(id.replace('inner', '')) || 1;
      return 500;
    };
    return [...copperLayers].sort((a, b) => rank(a.id) - rank(b.id));
  }, [copperLayers]);

  const allLayerIds = React.useMemo(() => orderedLayers.map(l => l.id), [orderedLayers]);

  useEffect(() => {
    if (!isOpen) return;
    setDrillMm(Number((initialDrillMm || 0.4).toFixed(2)));
    const init =
      initialLayers && initialLayers.length > 0
        ? allLayerIds.filter(id => initialLayers.includes(id))
        : allLayerIds;
    setSelectedLayers(init.length > 0 ? init : allLayerIds);
    setDraftLayers(init.length > 0 ? init : allLayerIds);
    setShowLayerPanel(false);
  }, [isOpen, initialDrillMm, initialOuterMm, initialLayers, allLayerIds]);

  if (!isOpen) return null;

  const toggleDraftLayer = (layerId: PcbLayerId) => {
    const idx = allLayerIds.indexOf(layerId);
    if (idx === -1) return;
    const isChecked = draftLayers.includes(layerId);
    let nextSet: Set<PcbLayerId>;
    if (!isChecked) {
      nextSet = new Set([...draftLayers, layerId]);
      // Automatically fill every middle layer between the minimum and maximum selected bounds
      const indices = Array.from(nextSet).map(id => allLayerIds.indexOf(id)).filter(i => i >= 0);
      const minI = Math.min(...indices);
      const maxI = Math.max(...indices);
      for (let i = minI; i <= maxI; i++) nextSet.add(allLayerIds[i]);
    } else {
      nextSet = new Set(draftLayers);
      nextSet.delete(layerId);
      // Keep contiguous span if removing middle or endpoint
      if (nextSet.size >= 2) {
        const remaining = Array.from(nextSet).map(id => allLayerIds.indexOf(id)).filter(i => i >= 0);
        const minI = Math.min(...remaining);
        const maxI = Math.max(...remaining);
        if (idx > minI && idx < maxI) {
          // Clicking an inner layer trims to the top side up to clicked layer
          nextSet = new Set(allLayerIds.slice(minI, idx + 1));
        }
      }
      if (nextSet.size === 0) nextSet.add(layerId);
    }
    setDraftLayers(allLayerIds.filter(id => nextSet.has(id)));
  };

  const allDraftSelected = allLayerIds.every(id => draftLayers.includes(id));

  const safeDrill = Math.max(0.15, Math.min(5, drillMm || 0.4));
  const computedOuter = Number(Math.max(safeDrill + 0.25, safeDrill * 2).toFixed(2));
  const matchPreset = presets.find(p => Math.abs(p.drillMm - safeDrill) < 0.02);

  const commitLayers = selectedLayers.length > 0 ? selectedLayers : allLayerIds;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="flex items-center gap-6 select-none">
        {/* Main Via Style Set Up Dialog */}
        <form
          onSubmit={e => {
            e.preventDefault();
            onApply({
              name: matchPreset ? matchPreset.name : `Custom (${computedOuter} / ${safeDrill}mm)`,
              outerMm: computedOuter,
              drillMm: safeDrill,
              layers: commitLayers,
              startLayer: commitLayers[0] || 'top',
              endLayer: commitLayers[commitLayers.length - 1] || 'bottom',
            });
          }}
          className="w-[245px] bg-white border border-slate-500 rounded-[22px] shadow-2xl overflow-hidden text-slate-900"
        >
          <div className="px-4 py-2.5 border-b border-slate-400 text-center">
            <h3 className="text-[14.5px] font-extrabold text-[#b45309]">Via style set up</h3>
          </div>

          <div className="p-4 space-y-3 text-[11.5px]">
            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                Change via style:
              </label>
              <div className="flex items-center border border-slate-400 rounded-lg px-2.5 py-1.5 bg-white">
                <input
                  type="number"
                  step="0.05"
                  min="0.15"
                  max="5"
                  value={drillMm}
                  onChange={e => setDrillMm(Number(e.target.value) || 0.4)}
                  autoFocus
                  className="w-full focus:outline-none font-medium"
                />
                <span className="text-[10.5px] text-slate-600 ml-1">mm</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-1">
                {selectedCount} via(s) • Pad {computedOuter}mm • Span: {commitLayers.length === allLayerIds.length ? 'All layers' : `${commitLayers.length} layers`}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setDraftLayers(commitLayers);
                setShowLayerPanel(s => !s);
              }}
              className="w-full py-1.5 rounded-lg border-2 border-[#1e3a8a] text-[#1e3a8a] hover:bg-sky-50 font-bold text-[11.5px] cursor-pointer"
            >
              Manage via style
            </button>

            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="w-full py-1.5 rounded-lg border border-red-500 text-red-600 hover:bg-red-50 font-bold text-[11.5px] cursor-pointer"
              >
                Delete via style
              </button>
            )}

            <div className="flex items-center justify-between gap-2.5 pt-1">
              <button
                type="button"
                onClick={onCancel}
                className="flex-1 py-1.5 rounded-lg border border-slate-400 bg-white hover:bg-slate-50 text-[12px] font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-1.5 rounded-lg bg-[#2e63b8] hover:bg-[#24519a] text-white text-[12px] font-bold cursor-pointer shadow-xs"
              >
                OK
              </button>
            </div>
          </div>
        </form>

        {/* Side Panel: Check layers to apply via style */}
        {showLayerPanel && (
          <div className="w-[215px] bg-white border border-slate-500 rounded-2xl shadow-2xl overflow-hidden text-slate-900">
            <div className="px-3 py-2 border-b border-slate-400 text-[10.5px] font-extrabold text-[#1e3a8a]">
              Check layers to apply via style
            </div>
            <div className="p-3 space-y-2 text-[11px]">
              <label className="flex items-center gap-2 font-semibold cursor-pointer pb-1 border-b border-slate-200">
                <input
                  type="checkbox"
                  checked={allDraftSelected}
                  onChange={() =>
                    setDraftLayers(allDraftSelected ? [allLayerIds[0]] : allLayerIds)
                  }
                  className="w-4 h-4 accent-[#2e63b8] rounded cursor-pointer"
                />
                <span>All layers</span>
              </label>

              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {orderedLayers.map(layer => {
                  const checked = draftLayers.includes(layer.id);
                  return (
                    <label
                      key={layer.id}
                      className="flex items-center gap-2 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDraftLayer(layer.id)}
                        className="w-4 h-4 accent-[#2e63b8] rounded cursor-pointer"
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: layer.color }}
                      />
                      <span className="truncate">{layer.name}</span>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLayerPanel(false)}
                  className="flex-1 py-1 rounded-lg border border-slate-400 bg-white hover:bg-slate-50 text-[11.5px] font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedLayers(draftLayers.length > 0 ? draftLayers : allLayerIds);
                    setShowLayerPanel(false);
                  }}
                  className="flex-1 py-1 rounded-lg bg-[#2e63b8] hover:bg-[#24519a] text-white text-[11.5px] font-bold cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export interface TextLineStyle {
  text: string;
  align: 'left' | 'center' | 'right';
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontSizePx: number;
  fontFamily: string;
}

export interface TextEditorResult {
  text: string;
  textLines: TextLineStyle[];
  fontSizePx: number;
  fontFamily: string;
  graphicType: 'silkscreen' | 'copper';
  layer: 'top' | 'bottom';
  mirrorX: boolean;
  mirrorY: boolean;
  textFallBack: boolean;
}

interface TextEditorDialogProps {
  isOpen: boolean;
  scope: 'schematic' | 'pcb';
  initialText?: string;
  initialLines?: TextLineStyle[];
  initialGraphicType?: 'silkscreen' | 'copper';
  initialLayer?: 'top' | 'bottom';
  initialMirrorX?: boolean;
  initialMirrorY?: boolean;
  initialTextFallBack?: boolean;
  onCancel: () => void;
  onDelete?: () => void;
  onConfirm: (vals: TextEditorResult) => void;
}

const TEXT_FONTS = [
  'Mogan Gothic',
  'Arial',
  'JetBrains Mono',
  'Roboto',
  'Courier New',
  'Georgia',
  'Verdana',
  'Consolas',
];

export const TextEditorDialog: React.FC<TextEditorDialogProps> = ({
  isOpen,
  scope,
  initialText = '',
  initialLines,
  initialGraphicType = 'silkscreen',
  initialLayer = 'top',
  initialMirrorX = false,
  initialMirrorY = false,
  initialTextFallBack = false,
  onCancel,
  onDelete,
  onConfirm,
}) => {
  const [lines, setLines] = useState<TextLineStyle[]>([
    { text: '', align: 'left', bold: false, italic: false, underline: false, fontSizePx: 12, fontFamily: 'Mogan Gothic' },
  ]);
  const [activeLineIdx, setActiveLineIdx] = useState(0);
  const [graphicType, setGraphicType] = useState<'silkscreen' | 'copper'>(initialGraphicType);
  const [layer, setLayer] = useState<'top' | 'bottom'>(initialLayer);
  const [mirrorX, setMirrorX] = useState(initialMirrorX);
  const [mirrorY, setMirrorY] = useState(initialMirrorY);
  const [textFallBack, setTextFallBack] = useState(initialTextFallBack);

  useEffect(() => {
    if (!isOpen) return;
    if (initialLines && initialLines.length > 0) {
      setLines(initialLines.slice(0, 5).map(l => ({ ...l, underline: Boolean(l.underline) })));
    } else {
      const split = (initialText || '').split('\n').slice(0, 5);
      setLines(
        (split.length > 0 ? split : ['']).map(t => ({
          text: t,
          align: 'left' as const,
          bold: false,
          italic: false,
          underline: false,
          fontSizePx: 12,
          fontFamily: 'Mogan Gothic',
        }))
      );
    }
    setActiveLineIdx(0);
    setGraphicType(initialGraphicType || 'silkscreen');
    setLayer(initialLayer === 'bottom' ? 'bottom' : 'top');
    setMirrorX(Boolean(initialMirrorX));
    setMirrorY(Boolean(initialMirrorY));
    setTextFallBack(Boolean(initialTextFallBack));
  }, [
    isOpen,
    initialText,
    initialLines,
    initialGraphicType,
    initialLayer,
    initialMirrorX,
    initialMirrorY,
    initialTextFallBack,
  ]);

  if (!isOpen) return null;

  const isSchematic = scope === 'schematic';
  const curLine = lines[activeLineIdx] || lines[0];

  const updateCurLine = (patch: Partial<TextLineStyle>) => {
    setLines(prev =>
      prev.map((ln, idx) => (idx === activeLineIdx ? { ...ln, ...patch } : ln))
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <form
        onSubmit={e => {
          e.preventDefault();
          const cleaned = lines.map(l => ({ ...l })).slice(0, 5);
          const combined = cleaned.map(l => l.text).join('\n').trim();
          if (!combined) {
            onCancel();
            return;
          }
          onConfirm({
            text: cleaned.map(l => l.text).join('\n'),
            textLines: cleaned,
            fontSizePx: curLine.fontSizePx,
            fontFamily: curLine.fontFamily,
            graphicType,
            layer,
            mirrorX,
            mirrorY,
            textFallBack,
          });
        }}
        className="w-full max-w-[445px] bg-white border border-slate-500 rounded-2xl shadow-2xl overflow-hidden text-slate-900 select-none"
      >
        <div className="px-5 py-2.5 border-b border-slate-400 flex items-center justify-between">
          <h3 className="text-[15px] font-extrabold text-[#b45309]">Text editor</h3>
          <button type="button" onClick={onCancel} className="p-0.5 rounded hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-4 text-[11.5px]">
          {/* Left: Multi-line editor (up to 5 lines) + per-line toolbar */}
          <div className="sm:col-span-7 space-y-2.5">
            <div className="bg-[#d6d6d6] border border-slate-600 p-1.5 min-h-[112px] flex flex-col justify-start gap-0.5">
              {lines.map((ln, idx) => (
                <input
                  key={`line-${idx}`}
                  type="text"
                  value={ln.text}
                  autoFocus={idx === 0}
                  onFocus={() => setActiveLineIdx(idx)}
                  onChange={e =>
                    setLines(prev =>
                      prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item))
                    )
                  }
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (lines.length < 5) {
                        const nextLine: TextLineStyle = {
                          text: '',
                          align: ln.align,
                          bold: ln.bold,
                          italic: ln.italic,
                          underline: ln.underline,
                          fontSizePx: ln.fontSizePx,
                          fontFamily: ln.fontFamily,
                        };
                        setLines(prev => [
                          ...prev.slice(0, idx + 1),
                          nextLine,
                          ...prev.slice(idx + 1),
                        ]);
                        setActiveLineIdx(idx + 1);
                      }
                    } else if (e.key === 'Backspace' && ln.text === '' && lines.length > 1) {
                      e.preventDefault();
                      setLines(prev => prev.filter((_, i) => i !== idx));
                      setActiveLineIdx(Math.max(0, idx - 1));
                    }
                  }}
                  placeholder={idx === 0 ? 'Type text (Enter for new line, max 5)...' : `Line ${idx + 1}`}
                  style={{
                    textAlign: ln.align,
                    fontWeight: ln.bold ? 700 : 400,
                    fontStyle: ln.italic ? 'italic' : 'normal',
                    textDecoration: ln.underline ? 'underline' : 'none',
                    fontSize: `${Math.min(18, Math.max(10, ln.fontSizePx))}px`,
                    fontFamily: ln.fontFamily,
                  }}
                  className={`w-full px-1 py-0.5 bg-transparent focus:outline-none rounded-xs ${
                    idx === activeLineIdx ? 'bg-white/60 ring-1 ring-sky-600' : ''
                  }`}
                />
              ))}
            </div>

            {/* Alignment + Bold + Italic Toolbar */}
            <div className="flex items-center gap-1.5">
              {(['left', 'center', 'right'] as const).map(al => (
                <button
                  key={al}
                  type="button"
                  onClick={() => updateCurLine({ align: al })}
                  title={`Align ${al} (current line)`}
                  className={`w-8 h-7 rounded-md border flex flex-col items-center justify-center gap-[2px] cursor-pointer ${
                    curLine.align === al
                      ? 'bg-sky-100 border-sky-600'
                      : 'bg-white border-slate-400 hover:bg-slate-50'
                  }`}
                >
                  <span className={`block h-[1.5px] w-4 bg-slate-800 ${al === 'right' ? 'ml-auto mr-1' : al === 'left' ? 'mr-auto ml-1' : ''}`} />
                  <span className={`block h-[1.5px] w-2.5 bg-slate-800 ${al === 'right' ? 'ml-auto mr-1' : al === 'left' ? 'mr-auto ml-1' : ''}`} />
                  <span className={`block h-[1.5px] w-4 bg-slate-800 ${al === 'right' ? 'ml-auto mr-1' : al === 'left' ? 'mr-auto ml-1' : ''}`} />
                </button>
              ))}
              <button
                type="button"
                onClick={() => updateCurLine({ bold: !curLine.bold })}
                title="Bold (current line)"
                className={`w-8 h-7 rounded-md border font-serif font-extrabold text-sm cursor-pointer ${
                  curLine.bold
                    ? 'bg-sky-100 border-sky-600 text-sky-900'
                    : 'bg-white border-slate-400 hover:bg-slate-50'
                }`}
              >
                B
              </button>
              <button
                type="button"
                onClick={() => updateCurLine({ italic: !curLine.italic })}
                title="Italic (current line)"
                className={`w-8 h-7 rounded-md border font-serif italic text-sm cursor-pointer ${
                  curLine.italic
                    ? 'bg-sky-100 border-sky-600 text-sky-900'
                    : 'bg-white border-slate-400 hover:bg-slate-50'
                }`}
              >
                I
              </button>
              <button
                type="button"
                onClick={() => updateCurLine({ underline: !curLine.underline })}
                title="Underline (current line)"
                className={`w-8 h-7 rounded-md border font-serif underline decoration-2 underline-offset-2 font-bold text-base leading-none cursor-pointer ${
                  curLine.underline
                    ? 'bg-sky-100 border-sky-600 text-sky-900'
                    : 'bg-white border-slate-400 hover:bg-slate-50'
                }`}
              >
                U
              </button>
            </div>

            <div className="space-y-2">
              <div>
                <label className="block text-[10.5px] font-semibold text-slate-800 mb-0.5">
                  Font size:
                </label>
                <div className="flex items-center border border-slate-400 rounded-lg px-2.5 py-1 bg-white">
                  <input
                    type="number"
                    min="6"
                    max="96"
                    value={curLine.fontSizePx}
                    onChange={e => updateCurLine({ fontSizePx: Math.max(6, Number(e.target.value) || 12) })}
                    className="w-full focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-500 ml-1">px</span>
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] font-semibold text-slate-800 mb-0.5">
                  Font type:
                </label>
                <select
                  value={curLine.fontFamily}
                  onChange={e => updateCurLine({ fontFamily: e.target.value })}
                  className="w-full border border-slate-400 rounded-lg px-2.5 py-1.5 bg-white"
                >
                  {TEXT_FONTS.map(f => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Right: Type, Layer, Mirror buttons, Text fall back, OK/Cancel */}
          <div className="sm:col-span-5 flex flex-col justify-between space-y-2.5">
            <div className="space-y-2.5">
              <div className={isSchematic ? 'opacity-40 pointer-events-none space-y-2.5' : 'space-y-2.5'}>
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-800 mb-0.5">
                    Choose type:
                  </label>
                  <select
                    disabled={isSchematic}
                    value={graphicType}
                    onChange={e => setGraphicType(e.target.value as 'silkscreen' | 'copper')}
                    className="w-full border border-slate-400 rounded-lg px-2.5 py-1.5 bg-white"
                  >
                    <option value="silkscreen">Silkscreen</option>
                    <option value="copper">Copper layer</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-800 mb-0.5">
                    Select layer:
                  </label>
                  <select
                    disabled={isSchematic}
                    value={layer}
                    onChange={e => setLayer(e.target.value as 'top' | 'bottom')}
                    className="w-full border border-slate-400 rounded-lg px-2.5 py-1.5 bg-white"
                  >
                    <option value="top">Top layer</option>
                    <option value="bottom">Bottom layer</option>
                  </select>
                </div>
              </div>

              {/* Mirror buttons placed right before Text fall back */}
              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setMirrorX(m => !m)}
                  title="Mirror sideways"
                  className={`flex-1 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                    mirrorX
                      ? 'bg-sky-100 border-sky-600 text-sky-900'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  ⇄ Mirror X
                </button>
                <button
                  type="button"
                  onClick={() => setMirrorY(m => !m)}
                  title="Mirror top-bottom"
                  className={`flex-1 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                    mirrorY
                      ? 'bg-sky-100 border-sky-600 text-sky-900'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  ⇅ Mirror Y
                </button>
              </div>

              <label
                className={`flex items-center gap-2 text-[11px] font-medium pt-0.5 ${
                  isSchematic ? 'opacity-40 pointer-events-none' : 'cursor-pointer'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={isSchematic}
                  checked={textFallBack}
                  onChange={e => setTextFallBack(e.target.checked)}
                  className="w-4 h-4 accent-[#2e63b8] rounded-full cursor-pointer"
                />
                <span>Apply Text fall back</span>
              </label>

              {onDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="text-[#ef4444] hover:text-red-700 text-[11.5px] font-semibold cursor-pointer"
                >
                  Delete
                </button>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="flex-1 py-1.5 rounded-lg border border-slate-400 bg-white hover:bg-slate-50 text-[12px] font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-1.5 rounded-lg bg-[#2e63b8] hover:bg-[#24519a] text-white text-[12px] font-bold cursor-pointer shadow-xs"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
