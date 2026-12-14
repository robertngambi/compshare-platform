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
  onCancel,
  onConfirm,
}) => {
  const isTht = initialBaseKind.startsWith('tht');
  const isRound = initialBaseKind.endsWith('round');
  const isChamfer = initialBaseKind.endsWith('chamfer');
  const isSlot = initialBaseKind === 'tht_slot';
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
  const [chamferPct, setChamferPct] = useState(initialChamferPct ?? 20);
  const [outerRadiusMm, setOuterRadiusMm] = useState(initialOuterRadius ?? 0.9);
  const [slotRadiusMm, setSlotRadiusMm] = useState(
    initialOuterRadius ?? (initialBreadth ? initialBreadth / 2 : 0.75)
  );
  const [drillRadiusMm, setDrillRadiusMm] = useState(initialDrillRadius ?? 0.4);

  // Movable dialog coordinates
  const [pos, setPos] = useState({ x: 320, y: 150 });
  const [dragging, setDragging] = useState<{ startX: number; startY: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    setName(initialName || '');
    setNameError(null);
    setLengthMm(initialLength ?? (isSlot ? 2.8 : 1.8));
    setBreadthMm(initialBreadth ?? 1.6);
    setRadiusPct(initialRadiusPct ?? 10);
    setChamferPct(initialChamferPct ?? 20);
    setOuterRadiusMm(initialOuterRadius ?? 0.9);
    setSlotRadiusMm(initialOuterRadius ?? (initialBreadth ? initialBreadth / 2 : 0.75));
    setDrillRadiusMm(initialDrillRadius ?? 0.4);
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

    onConfirm({
      baseKind: initialBaseKind,
      name: trimmed,
      mountType: isTht ? 'tht' : 'smd',
      shape,
      lengthMm: isRound ? outerRadiusMm * 2 : finalLength,
      breadthMm: isRound ? outerRadiusMm * 2 : finalBreadth,
      radiusPct: !isRound && !isChamfer && !isSlot ? radiusPct : undefined,
      chamferPct: isChamfer ? chamferPct : undefined,
      outerRadiusMm: isRound ? outerRadiusMm : isSlot ? slotRadiusMm : undefined,
      drillRadiusMm: isTht || isRound ? safeDrillR : undefined,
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
  const chPx = (Math.min(drawW, drawH) * (chamferPct || 0)) / 100;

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
                d={`M ${-drawW / 2 + chPx} ${-drawH / 2} L ${drawW / 2} ${-drawH / 2} L ${drawW / 2} ${
                  drawH / 2
                } L ${-drawW / 2} ${drawH / 2} L ${-drawW / 2} ${-drawH / 2 + chPx} Z`}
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
                <rect
                  x={-drawSlotHoleLen / 2}
                  y={-drawDrillH / 2}
                  width={drawSlotHoleLen}
                  height={drawDrillH}
                  rx={drawDrillH / 2}
                  fill="#0b1120"
                />
              ) : (
                <circle
                  cx={0}
                  cy={0}
                  r={Math.min(Math.min(drawW, drawH) * 0.44, Math.max(2, drillRadiusMm * scalePx))}
                  fill="#0b1120"
                />
              ))}
          </svg>
          <span className="absolute bottom-1 right-2 text-[9px] font-mono text-emerald-200/80">
            {isOblongFromRect ? 'Oblong pad (50% stadium)' : defaultTitle}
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
                  step="1"
                  min="0"
                  max="45"
                  value={chamferPct}
                  onChange={e => setChamferPct(Number(e.target.value) || 0)}
                  className="w-24 px-2 py-1 border border-slate-500 rounded font-mono text-xs"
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

        <div className="flex items-center justify-between gap-2 pt-2">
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
  onClose: () => void;
  onStartDrag: (traceId: string) => void;
  onChangeSize: (traceId: string, widthMm: number) => void;
  onChangeLayer: (traceId: string, layer: PcbLayerId) => void;
  onToggleExposed: (traceId: string) => void;
  onDelete: (traceId: string) => void;
}

export const TraceActionDialog: React.FC<TraceActionDialogProps> = ({
  trace,
  position,
  availableSizes,
  copperLayers,
  onClose,
  onStartDrag,
  onChangeSize,
  onChangeLayer,
  onToggleExposed,
  onDelete,
}) => {
  if (!trace || !position) return null;

  const safeLeft = Math.min(typeof window !== 'undefined' ? window.innerWidth - 260 : 900, Math.max(12, position.x + 10));
  const safeTop = Math.min(typeof window !== 'undefined' ? window.innerHeight - 280 : 600, Math.max(56, position.y - 20));
  const sizeOptions = Array.from(new Set([...availableSizes, trace.widthMm])).sort((a, b) => a - b);

  return (
    <div
      style={{ left: `${safeLeft}px`, top: `${safeTop}px` }}
      onClick={e => e.stopPropagation()}
      className="fixed z-50 w-60 bg-white border-2 border-[#1e3a8a] rounded-xl shadow-2xl overflow-hidden text-xs text-slate-900 select-none"
    >
      <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between">
        <span className="font-bold truncate">
          Trace ({trace.netName || 'NET'})
        </span>
        <button type="button" onClick={onClose} className="p-0.5 hover:bg-white/20 rounded cursor-pointer">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-2.5 space-y-2">
        <button
          type="button"
          onClick={() => onStartDrag(trace.id)}
          className="w-full px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-900 font-bold flex items-center gap-2 cursor-pointer"
        >
          <Move className="w-3.5 h-3.5" />
          <span>Drag trace</span>
        </button>

        <div className="space-y-1">
          <label className="block text-[11px] font-bold text-slate-600">Change trace size</label>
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

        <div className="space-y-1">
          <label className="block text-[11px] font-bold text-slate-600 flex items-center gap-1">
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
          className={`w-full px-2.5 py-1.5 rounded-lg border font-bold flex items-center justify-between cursor-pointer ${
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
          className="w-full px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-300 text-red-700 font-bold flex items-center gap-2 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );
};

interface BoardOutlineDimensionModalProps {
  isOpen: boolean;
  kind: 'rect' | 'circle' | 'arc';
  unitLabel?: string;
  initialLengthMm: number;
  initialBreadthMm: number;
  initialRadiusMm: number;
  onCancel: () => void;
  onConfirm: (vals: { lengthMm: number; breadthMm: number; radiusMm: number }) => void;
}

export const BoardOutlineDimensionModal: React.FC<BoardOutlineDimensionModalProps> = ({
  isOpen,
  kind,
  unitLabel = 'mm',
  initialLengthMm,
  initialBreadthMm,
  initialRadiusMm,
  onCancel,
  onConfirm,
}) => {
  const [lengthMm, setLengthMm] = useState(initialLengthMm);
  const [breadthMm, setBreadthMm] = useState(initialBreadthMm);
  const [radiusMm, setRadiusMm] = useState(initialRadiusMm);

  useEffect(() => {
    setLengthMm(Number(initialLengthMm.toFixed(2)));
    setBreadthMm(Number(initialBreadthMm.toFixed(2)));
    setRadiusMm(Number(initialRadiusMm.toFixed(2)));
  }, [isOpen, kind, initialLengthMm, initialBreadthMm, initialRadiusMm]);

  if (!isOpen) return null;

  const modalTitle =
    kind === 'circle'
      ? 'Circle Radius'
      : kind === 'arc'
      ? 'Arch Radius'
      : 'Rectangle Dimensions';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <form
        onSubmit={e => {
          e.preventDefault();
          onConfirm({
            lengthMm: Math.max(2, lengthMm || 40),
            breadthMm: Math.max(2, breadthMm || 30),
            radiusMm: Math.max(kind === 'rect' ? 0 : 1, radiusMm || 10),
          });
        }}
        className="w-full max-w-xs bg-white border-2 border-[#1e3a8a] rounded-xl shadow-2xl overflow-hidden text-slate-900"
      >
        <div className="px-4 py-2.5 bg-slate-900 text-white text-xs font-bold flex items-center justify-between">
          <span>{modalTitle}</span>
          <button type="button" onClick={onCancel} className="p-0.5 hover:bg-white/20 rounded cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-2.5 text-xs">
          {kind === 'rect' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <label className="font-bold text-slate-700">Length ({unitLabel}):</label>
                <input
                  type="number"
                  step="0.5"
                  min="2"
                  value={lengthMm}
                  onChange={e => setLengthMm(Number(e.target.value) || 40)}
                  autoFocus
                  className="w-24 px-2 py-1 border border-slate-400 rounded font-mono text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="font-bold text-slate-700">Breadth ({unitLabel}):</label>
                <input
                  type="number"
                  step="0.5"
                  min="2"
                  value={breadthMm}
                  onChange={e => setBreadthMm(Number(e.target.value) || 30)}
                  className="w-24 px-2 py-1 border border-slate-400 rounded font-mono text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="font-bold text-slate-700">Radius ({unitLabel}):</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max={Math.min(lengthMm, breadthMm) / 2}
                  value={radiusMm}
                  onChange={e => setRadiusMm(Math.max(0, Number(e.target.value) || 0))}
                  className="w-24 px-2 py-1 border border-slate-400 rounded font-mono text-xs"
                />
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <label className="font-bold text-slate-700">Radius ({unitLabel}):</label>
              <input
                type="number"
                step="0.5"
                min="1"
                value={radiusMm}
                onChange={e => setRadiusMm(Math.max(1, Number(e.target.value) || 10))}
                autoFocus
                className="w-24 px-2 py-1 border border-slate-400 rounded font-mono text-xs"
              />
            </div>
          )}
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

interface ZoneNetDialogProps {
  isOpen: boolean;
  nets: string[];
  onCancel: () => void;
  onConfirm: (netName: string) => void;
}

export const ZoneNetDialog: React.FC<ZoneNetDialogProps> = ({
  isOpen,
  nets,
  onCancel,
  onConfirm,
}) => {
  const [selectedNet, setSelectedNet] = useState(nets[0] || 'GND');

  useEffect(() => {
    setSelectedNet(nets[0] || 'GND');
  }, [isOpen, nets]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-sm bg-white border-2 border-[#1e3a8a] rounded-xl shadow-2xl overflow-hidden text-slate-900">
        <div className="px-4 py-2.5 bg-slate-900 text-white text-xs font-bold flex items-center justify-between">
          <span>Assign Copper Plane Net</span>
          <button type="button" onClick={onCancel} className="p-0.5 hover:bg-white/20 rounded cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 space-y-2 max-h-56 overflow-y-auto text-xs">
          {nets.map((net, idx) => (
            <label
              key={`${net}-${idx}`}
              className={`flex items-center gap-2 p-2 rounded border cursor-pointer ${
                selectedNet === net ? 'bg-amber-50 border-amber-500 font-bold' : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="zoneNet"
                checked={selectedNet === net}
                onChange={() => setSelectedNet(net)}
              />
              <span>
                #{idx + 1} • {net}
              </span>
            </label>
          ))}
        </div>

        <div className="px-4 py-2.5 bg-slate-100 border-t flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onConfirm(selectedNet)}
            className="px-5 py-1.5 rounded-lg bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-bold cursor-pointer"
          >
            OK
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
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
  presets: ViaStylePresetOption[];
  onCancel: () => void;
  onApply: (style: { name: string; outerMm: number; drillMm: number }) => void;
}

export const ViaStyleDialog: React.FC<ViaStyleDialogProps> = ({
  isOpen,
  selectedCount,
  initialOuterMm,
  initialDrillMm,
  presets,
  onCancel,
  onApply,
}) => {
  const [selectedName, setSelectedName] = useState(presets[0]?.name || 'Custom Via');
  const [outerMm, setOuterMm] = useState(initialOuterMm || 0.8);
  const [drillMm, setDrillMm] = useState(initialDrillMm || 0.4);

  useEffect(() => {
    if (!isOpen) return;
    const match = presets.find(
      p => Math.abs(p.outerMm - initialOuterMm) < 0.02 && Math.abs(p.drillMm - initialDrillMm) < 0.02
    );
    setSelectedName(match ? match.name : 'Custom Via');
    setOuterMm(Number((initialOuterMm || 0.8).toFixed(2)));
    setDrillMm(Number((initialDrillMm || 0.4).toFixed(2)));
  }, [isOpen, initialOuterMm, initialDrillMm, presets]);

  if (!isOpen) return null;

  const safeOuter = Math.max(0.25, outerMm || 0.8);
  const safeDrill = Math.max(0.1, Math.min(safeOuter * 0.85, drillMm || 0.4));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <form
        onSubmit={e => {
          e.preventDefault();
          onApply({ name: selectedName, outerMm: safeOuter, drillMm: safeDrill });
        }}
        className="w-full max-w-sm bg-white border-2 border-[#1e3a8a] rounded-2xl shadow-2xl overflow-hidden text-slate-900 select-none"
      >
        <div className="px-4 py-2.5 bg-slate-900 text-white text-xs font-bold flex items-center justify-between">
          <span>Via Styles ({selectedCount} selected)</span>
          <button
            type="button"
            onClick={onCancel}
            className="p-0.5 hover:bg-white/20 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {/* Live Scaled Via Preview */}
          <div className="h-20 rounded-xl bg-[#0f2e1c] flex items-center justify-between px-4 text-white">
            <svg width="64" height="64" viewBox="-24 -24 48 48">
              <circle
                cx={0}
                cy={0}
                r={Math.min(20, Math.max(6, safeOuter * 8))}
                fill="#eab308"
              />
              <circle
                cx={0}
                cy={0}
                r={Math.min(17, Math.max(3, safeDrill * 8))}
                fill="#0b1120"
              />
            </svg>
            <div className="text-right font-mono">
              <div className="text-xs font-bold text-amber-300">{selectedName}</div>
              <div className="text-[11px] text-slate-300">
                Pad {safeOuter.toFixed(2)}mm • Drill {safeDrill.toFixed(2)}mm
              </div>
            </div>
          </div>

          <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
            {presets.map(vs => {
              const active =
                Math.abs(vs.outerMm - safeOuter) < 0.015 && Math.abs(vs.drillMm - safeDrill) < 0.015;
              return (
                <button
                  key={vs.name}
                  type="button"
                  onClick={() => {
                    setSelectedName(vs.name);
                    setOuterMm(vs.outerMm);
                    setDrillMm(vs.drillMm);
                  }}
                  onDoubleClick={() => onApply(vs)}
                  className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between cursor-pointer transition ${
                    active
                      ? 'bg-sky-50 border-sky-600 text-sky-950 font-bold'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <span>{vs.name}</span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {vs.outerMm} / {vs.drillMm}mm
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Outer Size (mm)
              </label>
              <input
                type="number"
                step="0.05"
                min="0.25"
                max="8"
                value={outerMm}
                onChange={e => {
                  setSelectedName('Custom Via');
                  setOuterMm(Number(e.target.value) || 0.8);
                }}
                className="w-full px-2.5 py-1 border border-slate-400 rounded font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Drill Hole (mm)
              </label>
              <input
                type="number"
                step="0.05"
                min="0.1"
                max="6"
                value={drillMm}
                onChange={e => {
                  setSelectedName('Custom Via');
                  setDrillMm(Number(e.target.value) || 0.4);
                }}
                className="w-full px-2.5 py-1 border border-slate-400 rounded font-mono text-xs"
              />
            </div>
          </div>
        </div>

        <div className="px-4 py-2.5 bg-slate-100 border-t flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white text-xs font-bold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold cursor-pointer"
          >
            Apply Style
          </button>
        </div>
      </form>
    </div>
  );
};
