import React, { useState, useRef } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { ElectronicComponent } from '../types';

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
  const boxH = Math.max(110, (maxVertPins + 1) * pinPitch);
  const boxW = Math.max(124, maxHorizPins > 0 ? (maxHorizPins + 1) * 26 : 124);

  const svgW = Math.max(280, boxW + 110);
  const boxX = (svgW - boxW) / 2;
  const boxY = hasFourSides ? 42 : 28;
  const svgH = boxY + boxH + (hasFourSides ? 44 : 28);

  return (
    <div
      className="relative w-full h-full min-h-[220px] bg-[#d9d5c5] border border-[#a89d88] rounded overflow-hidden select-none cursor-grab active:cursor-grabbing flex items-center justify-center"
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
      onWheel={onWheel}
    >
      {/* Background Engineering Grid */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-20">
        <defs>
          <pattern id="schematicGrid" width="16" height="16" patternUnits="userSpaceOnUse">
            <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#75654c" strokeWidth="0.5" />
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
          width="260"
          height="210"
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="overflow-visible"
        >
          {/* Main IC Symbol Box */}
          <rect
            x={boxX}
            y={boxY}
            width={boxW}
            height={boxH}
            fill="#d2cdba"
            stroke="#6e3729"
            strokeWidth="2.5"
          />

          {/* Center Component Meta inside Box */}
          <text
            x={svgW / 2}
            y={boxY + boxH / 2 - 4}
            fontSize="9"
            fontFamily="monospace"
            fill="#523927"
            textAnchor="middle"
            fontWeight="bold"
          >
            {component.packageType}
          </text>
          {component.mountType && (
            <text
              x={svgW / 2}
              y={boxY + boxH / 2 + 8}
              fontSize="7.5"
              fontFamily="sans-serif"
              fill="#6e5745"
              textAnchor="middle"
            >
              {component.mountType}
            </text>
          )}

          {/* Left Pins */}
          {leftPins.map((pin, index) => {
            const spacing = boxH / (leftPins.length + 1);
            const y = boxY + (index + 1) * spacing;
            return (
              <g key={`l-${pin.number}-${index}`}>
                <line x1={boxX - 26} y1={y} x2={boxX} y2={y} stroke="#6e3729" strokeWidth="2" />
                <text
                  x={boxX - 31}
                  y={y + 3}
                  fontSize="8.5"
                  fontFamily="monospace"
                  fill="#5c3022"
                  textAnchor="end"
                  fontWeight="bold"
                >
                  {pin.number}
                </text>
                <text
                  x={boxX + 6}
                  y={y + 3}
                  fontSize="8.5"
                  fontFamily="sans-serif"
                  fill="#412419"
                  fontWeight="600"
                >
                  {pin.name}
                </text>
              </g>
            );
          })}

          {/* Right Pins */}
          {rightPins.map((pin, index) => {
            const spacing = boxH / (rightPins.length + 1);
            const y = boxY + (index + 1) * spacing;
            return (
              <g key={`r-${pin.number}-${index}`}>
                <line x1={boxX + boxW} y1={y} x2={boxX + boxW + 26} y2={y} stroke="#6e3729" strokeWidth="2" />
                <text
                  x={boxX + boxW + 31}
                  y={y + 3}
                  fontSize="8.5"
                  fontFamily="monospace"
                  fill="#5c3022"
                  textAnchor="start"
                  fontWeight="bold"
                >
                  {pin.number}
                </text>
                <text
                  x={boxX + boxW - 6}
                  y={y + 3}
                  fontSize="8.5"
                  fontFamily="sans-serif"
                  fill="#412419"
                  textAnchor="end"
                  fontWeight="600"
                >
                  {pin.name}
                </text>
              </g>
            );
          })}

          {/* Top Pins */}
          {topPins.map((pin, index) => {
            const spacing = boxW / (topPins.length + 1);
            const x = boxX + (index + 1) * spacing;
            return (
              <g key={`t-${pin.number}-${index}`}>
                <line x1={x} y1={boxY - 22} x2={x} y2={boxY} stroke="#6e3729" strokeWidth="2" />
                <text
                  x={x}
                  y={boxY - 26}
                  fontSize="8"
                  fontFamily="monospace"
                  fill="#5c3022"
                  textAnchor="middle"
                  fontWeight="bold"
                >
                  {pin.number}
                </text>
                <text
                  x={x}
                  y={boxY + 11}
                  fontSize="7.5"
                  fontFamily="sans-serif"
                  fill="#412419"
                  textAnchor="middle"
                  fontWeight="600"
                >
                  {pin.name}
                </text>
              </g>
            );
          })}

          {/* Bottom Pins */}
          {bottomPins.map((pin, index) => {
            const spacing = boxW / (bottomPins.length + 1);
            const x = boxX + (index + 1) * spacing;
            return (
              <g key={`b-${pin.number}-${index}`}>
                <line x1={x} y1={boxY + boxH} x2={x} y2={boxY + boxH + 22} stroke="#6e3729" strokeWidth="2" />
                <text
                  x={x}
                  y={boxY + boxH + 31}
                  fontSize="8"
                  fontFamily="monospace"
                  fill="#5c3022"
                  textAnchor="middle"
                  fontWeight="bold"
                >
                  {pin.number}
                </text>
                <text
                  x={x}
                  y={boxY + boxH - 6}
                  fontSize="7.5"
                  fontFamily="sans-serif"
                  fill="#412419"
                  textAnchor="middle"
                  fontWeight="600"
                >
                  {pin.name}
                </text>
              </g>
            );
          })}

          {/* Component reference/name */}
          <text
            x={svgW / 2}
            y={hasFourSides ? 11 : 18}
            fontSize="9.5"
            fontFamily="monospace"
            fill="#523927"
            textAnchor="middle"
            fontWeight="bold"
          >
            U? ({component.name.slice(0, 14)}) • {component.pins.length} Pins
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
