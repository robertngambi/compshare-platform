import React from 'react';

/**
 * Renders custom internal SVG schematic artwork for Optocouplers (matching
 * Optocoupler types.pdf: Photo-Transistor, Photovoltaic, Photo-Darlington,
 * Photo-SCR, Schmitt Trigger, Photo-TRIAC) and Tactile Push-Button Switches
 * (DTS-6 4-pin and ITS 2-pin/4-pin micro tact switches).
 * Returns null if the component uses the standard IC box rendering.
 */
export function renderCustomSchematicSymbolBody(
  name: string,
  boxW: number,
  boxH: number,
  strokeCol: string,
  isSelected: boolean
): React.ReactNode | null {
  const up = (name || '').toUpperCase();
  const isOpto =
    up.includes('4N25') ||
    up.includes('4N26') ||
    up.includes('VOM1271') ||
    up.includes('4N29') ||
    up.includes('4N30') ||
    up.includes('4N39') ||
    up.includes('4N40') ||
    up.includes('VOH1016') ||
    up.includes('BRT12') ||
    up.includes('BRT13');
  const isTact4 =
    up.startsWith('DTS-') ||
    up.startsWith('DTSM-') ||
    /^ITS-(A001|A003|A004|A005|A006|A007|A008|A009|B003|B004|B005|B008|C003|C004|D001|D002|D003|D004)/.test(up);
  const isTact2 = /^ITS-(A002|B001|B002|B006|B007|C001|C002)/.test(up);

  if (isOpto) {
    const ledX = -boxW * 0.24;
    const ledFill = isSelected ? '#dc2626' : '#ef4444';
    const outX = boxW * 0.22;
    const topY = -boxH * 0.28;
    const botY = boxH * 0.28;
    const isPv = up.includes('VOM1271');
    const isDarl = up.includes('4N29') || up.includes('4N30');
    const isScr = up.includes('4N39') || up.includes('4N40');
    const isSchmitt = up.includes('VOH1016');
    const isTriac = up.includes('BRT12') || up.includes('BRT13');

    return (
      <g pointerEvents="none">
        {/* Input LED */}
        <line x1={-boxW / 2} y1={topY} x2={ledX} y2={topY} stroke={strokeCol} strokeWidth={1.3} />
        <line x1={ledX} y1={topY} x2={ledX} y2={-6} stroke={strokeCol} strokeWidth={1.3} />
        <polygon points={`${ledX - 6},-6 ${ledX + 6},-6 ${ledX},5`} fill={ledFill} stroke={ledFill} strokeWidth={0.8} />
        <line x1={ledX - 6} y1={5} x2={ledX + 6} y2={5} stroke={ledFill} strokeWidth={1.5} />
        <line x1={ledX} y1={5} x2={ledX} y2={botY * 0.55} stroke={strokeCol} strokeWidth={1.3} />
        <line x1={ledX} y1={botY * 0.55} x2={-boxW / 2} y2={botY * 0.55} stroke={strokeCol} strokeWidth={1.3} />
        {/* Dual optical arrows across isolation barrier */}
        <g stroke={ledFill} strokeWidth={1.1} fill="none">
          <line x1={ledX + 8} y1={-4} x2={-1} y2={2} />
          <polyline points="-4,2 -1,2 -1,-1" />
          <line x1={ledX + 8} y1={3} x2={-1} y2={9} />
          <polyline points="-4,9 -1,9 -1,6" />
        </g>
        {/* Dashed isolation barrier */}
        <line x1={0} y1={-boxH / 2 + 4} x2={0} y2={boxH / 2 - 4} stroke="#334155" strokeWidth={1} strokeDasharray="3 3" />

        {/* Output stage matching exact optocoupler type */}
        {isPv && (
          <g stroke={strokeCol} strokeWidth={1.25} fill="#0f172a">
            <line x1={outX} y1={topY} x2={outX} y2={-11} />
            <polygon points={`${outX - 4.5},-11 ${outX + 4.5},-11 ${outX},-3`} />
            <line x1={outX - 4.5} y1={-3} x2={outX + 4.5} y2={-3} />
            <line x1={outX} y1={-3} x2={outX} y2={4} />
            <polygon points={`${outX - 4.5},4 ${outX + 4.5},4 ${outX},12`} />
            <line x1={outX - 4.5} y1={12} x2={outX + 4.5} y2={12} />
            <line x1={outX} y1={12} x2={outX} y2={botY} />
            <line x1={outX} y1={topY} x2={boxW / 2} y2={topY} />
            <line x1={outX} y1={botY} x2={boxW / 2} y2={botY} />
          </g>
        )}

        {!isPv && !isDarl && !isScr && !isSchmitt && !isTriac && (
          /* Photo-Transistor (4N25, 4N26) */
          <g stroke={strokeCol} strokeWidth={1.3} fill="none">
            <line x1={outX - 6} y1={-8} x2={outX - 6} y2={9} strokeWidth={1.9} />
            <line x1={outX - 6} y1={-3} x2={outX + 5} y2={-10} />
            <line x1={outX + 5} y1={-10} x2={outX + 5} y2={0} />
            <line x1={outX - 6} y1={4} x2={outX + 5} y2={12} />
            <line x1={outX + 5} y1={12} x2={outX + 5} y2={botY} />
            <line x1={outX + 5} y1={0} x2={boxW / 2} y2={0} />
            <line x1={outX + 5} y1={botY} x2={boxW / 2} y2={botY} />
            <line x1={outX - 6} y1={topY} x2={outX - 10} y2={topY} />
          </g>
        )}

        {isDarl && (
          /* Photo-Darlington (4N29M, 4N30M) */
          <g stroke={strokeCol} strokeWidth={1.2} fill="none">
            <line x1={outX - 9} y1={-10} x2={outX - 9} y2={2} strokeWidth={1.7} />
            <line x1={outX - 9} y1={-7} x2={outX + 3} y2={-13} />
            <line x1={outX - 9} y1={-1} x2={outX - 1} y2={4} />
            <line x1={outX - 1} y1={1} x2={outX - 1} y2={13} strokeWidth={1.7} />
            <line x1={outX - 1} y1={4} x2={outX + 7} y2={0} />
            <line x1={outX - 1} y1={10} x2={outX + 7} y2={15} />
            <line x1={outX + 3} y1={-13} x2={outX + 7} y2={-13} />
            <line x1={outX + 7} y1={-13} x2={outX + 7} y2={0} />
            <line x1={outX + 7} y1={0} x2={boxW / 2} y2={0} />
            <line x1={outX + 7} y1={15} x2={boxW / 2} y2={botY} />
          </g>
        )}

        {isScr && (
          /* Photo-SCR (4N39, 4N40) */
          <g stroke={strokeCol} strokeWidth={1.2} fill="#0f172a">
            <line x1={outX} y1={-13} x2={outX} y2={-5} />
            <polygon points={`${outX - 5.5},-5 ${outX + 5.5},-5 ${outX},5`} />
            <line x1={outX - 5.5} y1={5} x2={outX + 5.5} y2={5} strokeWidth={1.6} />
            <line x1={outX} y1={5} x2={outX} y2={14} />
            <line x1={outX - 3} y1={5} x2={outX - 8} y2={12} />
            <line x1={outX} y1={0} x2={boxW / 2} y2={0} />
            <line x1={outX} y1={14} x2={boxW / 2} y2={botY} />
          </g>
        )}

        {isSchmitt && (
          /* Inverting Schmitt Trigger Gate (VOH1016) */
          <g stroke={strokeCol} strokeWidth={1.25} fill="#e0f2fe">
            <polygon points={`${outX - 9},-8 ${outX - 9},8 ${outX + 7},0`} />
            <circle cx={outX + 9.5} cy={0} r={2.2} fill="#fef08a" />
            <polyline points={`${outX - 6},2 ${outX - 4},2 ${outX - 3},-2 ${outX - 1},-2`} fill="none" strokeWidth={0.9} />
            <polyline points={`${outX - 6},2 ${outX - 5},-2 ${outX - 1},-2`} fill="none" strokeWidth={0.9} />
            <line x1={outX + 11.7} y1={0} x2={boxW / 2} y2={0} />
          </g>
        )}

        {isTriac && (
          /* Bidirectional Photo-TRIAC (BRT12, BRT13) */
          <g stroke={strokeCol} strokeWidth={1.2} fill="#312e81">
            <line x1={outX - 8} y1={-6} x2={outX + 8} y2={-6} strokeWidth={1.4} />
            <line x1={outX - 8} y1={6} x2={outX + 8} y2={6} strokeWidth={1.4} />
            <polygon points={`${outX - 7},-6 ${outX + 1},-6 ${outX - 3},6`} />
            <polygon points={`${outX + 7},6 ${outX - 1},6 ${outX + 3},-6`} />
            <line x1={outX} y1={-6} x2={outX} y2={topY} />
            <line x1={outX} y1={6} x2={outX} y2={botY} />
            <line x1={outX} y1={topY} x2={boxW / 2} y2={topY} />
            <line x1={outX} y1={botY} x2={boxW / 2} y2={botY} />
          </g>
        )}
      </g>
    );
  }

  if (isTact4) {
    /* 4-Pin Tactile Push-Button Switch (matching DTS-6 circuit diagram) */
    const yTop = -boxH * 0.25;
    const yBot = boxH * 0.25;
    return (
      <g stroke={strokeCol} strokeWidth={1.45} fill="none" pointerEvents="none">
        {/* Internal shorted top bar (1 - 2) */}
        <line x1={-boxW / 2} y1={yTop} x2={boxW / 2} y2={yTop} />
        {/* Internal shorted bottom bar (3 - 4) */}
        <line x1={-boxW / 2} y1={yBot} x2={boxW / 2} y2={yBot} />
        {/* Normally-open tactile switch bridge between bars */}
        <circle cx={0} cy={yTop} r={1.8} fill={strokeCol} />
        <circle cx={0} cy={yBot} r={1.8} fill={strokeCol} />
        <line x1={-6} y1={yBot - 2} x2={-6} y2={yTop + 2} strokeWidth={1.7} />
        <line x1={-12} y1={0} x2={-6} y2={0} strokeWidth={1.3} />
        <line x1={-12} y1={-5} x2={-12} y2={5} strokeWidth={1.8} />
      </g>
    );
  }

  if (isTact2) {
    /* 2-Pin Momentary Tactile Push-Button Switch */
    return (
      <g stroke={strokeCol} strokeWidth={1.5} fill="none" pointerEvents="none">
        <line x1={-boxW / 2} y1={0} x2={-9} y2={0} />
        <line x1={9} y1={0} x2={boxW / 2} y2={0} />
        <circle cx={-9} cy={0} r={2} fill={strokeCol} />
        <circle cx={9} cy={0} r={2} fill={strokeCol} />
        <line x1={-10} y1={-6} x2={10} y2={-6} strokeWidth={1.8} />
        <line x1={0} y1={-6} x2={0} y2={-12} strokeWidth={1.4} />
        <line x1={-5} y1={-12} x2={5} y2={-12} strokeWidth={1.6} />
      </g>
    );
  }

  return null;
}
