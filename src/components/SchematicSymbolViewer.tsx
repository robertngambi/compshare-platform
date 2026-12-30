import React, { useState, useRef } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { ElectronicComponent } from '../types';
import { renderDiscreteSymbolSvg, resolveDiscreteSymbolKind } from './pcbDesigner/customSchematicSymbols';

interface SchematicSymbolViewerProps {
  component: ElectronicComponent;
}

export const SchematicSymbolViewer: React.FC<SchematicSymbolViewerProps> = ({ component }) => {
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
    setScale(prev => Math.max(0.4, Math.min(prev * factor, 3.5)));
  };

  const leftPins = component.pins.filter(p => p.side === 'left');
  const rightPins = component.pins.filter(p => p.side === 'right');
  const topPins = component.pins.filter(p => p.side === 'top');
  const bottomPins = component.pins.filter(p => p.side === 'bottom');

  const maxVertPins = Math.max(leftPins.length, rightPins.length, 3);
  const maxHorizPins = Math.max(topPins.length, bottomPins.length, 0);

  const hasFourSides = topPins.length > 0 || bottomPins.length > 0;

  // Dynamically size schematic IC box to hold all pins cleanly
  const pinPitch = maxVertPins > 8 ? 16 : 22;
  const topBotMargin = (topPins.length > 0 ? 30 : 0) + (bottomPins.length > 0 ? 30 : 0);
  const boxH = Math.max(116 + topBotMargin, (maxVertPins + 1) * pinPitch + topBotMargin);
  const boxW = Math.max(128, maxHorizPins > 0 ? (maxHorizPins + 1) * 20 + 30 : 128);

  const svgW = Math.max(280, boxW + 110);
  const boxX = (svgW - boxW) / 2;
  const boxY = hasFourSides ? 46 : 28;
  const svgH = boxY + boxH + (hasFourSides ? 46 : 28);

  const isInvertedPin = (name: string) =>
    /^([!/~]|N_)/.test(name.trim()) || /(RSTB|RESETB|SUSPENDB|CSB|OEB|ENB|_N|_B)$/i.test(name.trim());
  const isNoConnectPin = (name: string) => /^(NC|DNC|N\.C\.)$/i.test(name.trim());
  const discreteKind = resolveDiscreteSymbolKind(
    component.name,
    component.packageType,
    component.subCategory,
    component.packageSpec?.family
  );

  return (
    <div
      className="relative w-full h-full min-h-[220px] bg-[#fdfcf5] border border-[#cbd5e1] rounded overflow-hidden select-none cursor-grab active:cursor-grabbing flex items-center justify-center"
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
      onWheel={onWheel}
    >
      {/* Background EDA Schematic Sheet Grid */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-65">
        <defs>
          <pattern id="schematicGridMinor" width="12" height="12" patternUnits="userSpaceOnUse">
            <path d="M 12 0 L 0 0 0 12" fill="none" stroke="#ecebe2" strokeWidth="0.6" />
          </pattern>
          <pattern id="schematicGrid" width="60" height="60" patternUnits="userSpaceOnUse">
            <rect width="60" height="60" fill="url(#schematicGridMinor)" />
            <path d="M 60 0 L 0 0 0 60" fill="none" stroke="#dcdac9" strokeWidth="0.9" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#schematicGrid)" />
      </svg>

      {/* Symbol Graphics Canvas */}
      <div
        className="transition-transform duration-75 origin-center"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
        }}
      >
        <svg
          width="270"
          height="215"
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="overflow-visible"
        >
          {discreteKind ? (
            <g>
              <rect
                x={boxX}
                y={boxY}
                width={boxW}
                height={boxH}
                rx="10"
                fill="#ffffff"
                stroke="#cbd5e1"
                strokeWidth="1.2"
              />
              <g transform={`translate(${svgW / 2}, ${boxY + boxH / 2})`}>
                {renderDiscreteSymbolSvg(discreteKind, Math.min(boxW * 0.44, 60), Math.min(boxH * 0.42, 46), '#334155', true)}
              </g>
              <text
                x={svgW / 2}
                y={boxY + boxH - 8}
                fontSize="7.5"
                fontFamily="monospace"
                fill="#64748b"
                textAnchor="middle"
              >
                {component.packageType}{component.mountType ? ` • ${component.mountType}` : ''}
              </text>
            </g>
          ) : (
            <>
              {/* Main IC Symbol Box (EDA cream yellow with maroon border) */}
              <rect
                x={boxX}
                y={boxY}
                width={boxW}
                height={boxH}
                fill="#fff9b5"
                stroke="#7f1d1d"
                strokeWidth="2"
              />

              {/* Center Component Meta inside Box */}
              <text
                x={svgW / 2}
                y={boxY + boxH / 2 - 4}
                fontSize="8.5"
                fontFamily="monospace"
                fill="#7f1d1d"
                textAnchor="middle"
                fontWeight="bold"
              >
                {component.packageType}
              </text>
              {component.mountType && (
                <text
                  x={svgW / 2}
                  y={boxY + boxH / 2 + 8}
                  fontSize="7"
                  fontFamily="sans-serif"
                  fill="#64748b"
                  textAnchor="middle"
                >
                  {component.mountType}
                </text>
              )}
            </>
          )}

          {/* Left Pins */}
          {!discreteKind && leftPins.map((pin, index) => {
            const topPad = topPins.length > 0 ? 24 : 0;
            const botPad = bottomPins.length > 0 ? 24 : 0;
            const usableH = Math.max(40, boxH - topPad - botPad);
            const spacing = usableH / (leftPins.length + 1);
            const y = boxY + topPad + (index + 1) * spacing;
            const inverted = isInvertedPin(pin.name);
            const nc = isNoConnectPin(pin.name);
            return (
              <g key={`l-${pin.number}-${index}`}>
                <line x1={boxX - 26} y1={y} x2={inverted ? boxX - 5 : boxX} y2={y} stroke="#7f1d1d" strokeWidth="1.6" />
                {inverted && (
                  <circle cx={boxX - 2.6} cy={y} r="2.6" fill="#fdfcf5" stroke="#7f1d1d" strokeWidth="1.3" />
                )}
                {nc && (
                  <g stroke="#7f1d1d" strokeWidth="1.2">
                    <line x1={boxX - 29} y1={y - 3} x2={boxX - 23} y2={y + 3} />
                    <line x1={boxX - 29} y1={y + 3} x2={boxX - 23} y2={y - 3} />
                  </g>
                )}
                <text
                  x={boxX - 8}
                  y={y - 3}
                  fontSize="7.8"
                  fontFamily="monospace"
                  fill="#475569"
                  textAnchor="end"
                  fontWeight="bold"
                >
                  {pin.number}
                </text>
                <text
                  x={boxX + 6}
                  y={y + 3}
                  fontSize="8"
                  fontFamily="serif"
                  fill="#0f172a"
                  fontWeight="600"
                >
                  {pin.name}
                </text>
              </g>
            );
          })}

          {/* Right Pins */}
          {!discreteKind && rightPins.map((pin, index) => {
            const topPad = topPins.length > 0 ? 24 : 0;
            const botPad = bottomPins.length > 0 ? 24 : 0;
            const usableH = Math.max(40, boxH - topPad - botPad);
            const spacing = usableH / (rightPins.length + 1);
            const y = boxY + topPad + (index + 1) * spacing;
            const inverted = isInvertedPin(pin.name);
            const nc = isNoConnectPin(pin.name);
            return (
              <g key={`r-${pin.number}-${index}`}>
                <line
                  x1={inverted ? boxX + boxW + 5 : boxX + boxW}
                  y1={y}
                  x2={boxX + boxW + 26}
                  y2={y}
                  stroke="#7f1d1d"
                  strokeWidth="1.6"
                />
                {inverted && (
                  <circle cx={boxX + boxW + 2.6} cy={y} r="2.6" fill="#fdfcf5" stroke="#7f1d1d" strokeWidth="1.3" />
                )}
                {nc && (
                  <g stroke="#7f1d1d" strokeWidth="1.2">
                    <line x1={boxX + boxW + 23} y1={y - 3} x2={boxX + boxW + 29} y2={y + 3} />
                    <line x1={boxX + boxW + 23} y1={y + 3} x2={boxX + boxW + 29} y2={y - 3} />
                  </g>
                )}
                <text
                  x={boxX + boxW + 8}
                  y={y - 3}
                  fontSize="7.8"
                  fontFamily="monospace"
                  fill="#475569"
                  textAnchor="start"
                  fontWeight="bold"
                >
                  {pin.number}
                </text>
                <text
                  x={boxX + boxW - 6}
                  y={y + 3}
                  fontSize="8"
                  fontFamily="serif"
                  fill="#0f172a"
                  textAnchor="end"
                  fontWeight="600"
                >
                  {pin.name}
                </text>
              </g>
            );
          })}

          {/* Top Pins — vertical pin numbers outside & vertical pin names inside */}
          {!discreteKind && topPins.map((pin, index) => {
            const spacing = boxW / (topPins.length + 1);
            const x = boxX + (index + 1) * spacing;
            const inverted = isInvertedPin(pin.name);
            const nc = isNoConnectPin(pin.name);
            const numX = x - 3.5;
            const numY = boxY - 6;
            const nameX = x + 3;
            const nameY = boxY + 5;
            return (
              <g key={`t-${pin.number}-${index}`}>
                <line x1={x} y1={boxY - 24} x2={x} y2={inverted ? boxY - 5 : boxY} stroke="#7f1d1d" strokeWidth="1.6" />
                {inverted && (
                  <circle cx={x} cy={boxY - 2.6} r="2.6" fill="#fdfcf5" stroke="#7f1d1d" strokeWidth="1.3" />
                )}
                {nc && (
                  <g stroke="#7f1d1d" strokeWidth="1.2">
                    <line x1={x - 3} y1={boxY - 27} x2={x + 3} y2={boxY - 21} />
                    <line x1={x - 3} y1={boxY - 21} x2={x + 3} y2={boxY - 27} />
                  </g>
                )}
                <text
                  x={numX}
                  y={numY}
                  transform={`rotate(-90 ${numX} ${numY})`}
                  fontSize="7.5"
                  fontFamily="monospace"
                  fill="#475569"
                  textAnchor="start"
                  fontWeight="bold"
                >
                  {pin.number}
                </text>
                <text
                  x={nameX}
                  y={nameY}
                  transform={`rotate(-90 ${nameX} ${nameY})`}
                  fontSize="7.4"
                  fontFamily="serif"
                  fill="#0f172a"
                  textAnchor="end"
                  fontWeight="600"
                >
                  {pin.name}
                </text>
              </g>
            );
          })}

          {/* Bottom Pins — vertical pin numbers outside & vertical pin names inside */}
          {!discreteKind && bottomPins.map((pin, index) => {
            const spacing = boxW / (bottomPins.length + 1);
            const x = boxX + (index + 1) * spacing;
            const inverted = isInvertedPin(pin.name);
            const nc = isNoConnectPin(pin.name);
            const numX = x - 3.5;
            const numY = boxY + boxH + 6;
            const nameX = x + 3;
            const nameY = boxY + boxH - 5;
            return (
              <g key={`b-${pin.number}-${index}`}>
                <line x1={x} y1={inverted ? boxY + boxH + 5 : boxY + boxH} x2={x} y2={boxY + boxH + 24} stroke="#7f1d1d" strokeWidth="1.6" />
                {inverted && (
                  <circle cx={x} cy={boxY + boxH + 2.6} r="2.6" fill="#fdfcf5" stroke="#7f1d1d" strokeWidth="1.3" />
                )}
                {nc && (
                  <g stroke="#7f1d1d" strokeWidth="1.2">
                    <line x1={x - 3} y1={boxY + boxH + 21} x2={x + 3} y2={boxY + boxH + 27} />
                    <line x1={x - 3} y1={boxY + boxH + 27} x2={x + 3} y2={boxY + boxH + 21} />
                  </g>
                )}
                <text
                  x={numX}
                  y={numY}
                  transform={`rotate(-90 ${numX} ${numY})`}
                  fontSize="7.5"
                  fontFamily="monospace"
                  fill="#475569"
                  textAnchor="end"
                  fontWeight="bold"
                >
                  {pin.number}
                </text>
                <text
                  x={nameX}
                  y={nameY}
                  transform={`rotate(-90 ${nameX} ${nameY})`}
                  fontSize="7.4"
                  fontFamily="serif"
                  fill="#0f172a"
                  textAnchor="start"
                  fontWeight="600"
                >
                  {pin.name}
                </text>
              </g>
            );
          })}

          {/* Component designator & part number */}
          <text
            x={boxX}
            y={hasFourSides ? 11 : 18}
            fontSize="9"
            fontFamily="serif"
            fill="#1e3a8a"
            textAnchor="start"
            fontWeight="bold"
          >
            U1
          </text>
          <text
            x={boxX + boxW}
            y={hasFourSides ? 11 : 18}
            fontSize="8.8"
            fontFamily="serif"
            fill="#1e293b"
            textAnchor="end"
            fontWeight="bold"
          >
            {component.name.slice(0, 18)} ({component.pins.length}P)
          </text>
        </svg>
      </div>

      {/* Floating Zoom & Reset Toolbar */}
      <div className="absolute bottom-2 right-2 flex items-center gap-1 bg-black/60 backdrop-blur-xs p-1 rounded-md text-white/90 text-xs shadow-md">
        <button
          onClick={() => setScale(s => Math.min(s * 1.25, 3.5))}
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

      <div className="absolute top-2 left-2 pointer-events-none text-[10px] font-mono text-[#5f4937] bg-white/60 px-1.5 py-0.5 rounded">
        {component.manufacturer ? `${component.manufacturer} • ` : ''}Drag to pan • Scroll to zoom
      </div>
    </div>
  );
};
