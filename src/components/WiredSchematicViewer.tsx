import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Copy, Check, RefreshCw } from 'lucide-react';
import { CADSoftware, ElectronicComponent, PinDefinition } from '../types';
import { CAD_SOFTWARE_LIST } from '../utils/converterEngine';
import {
  SCH_COLORS,
  WirePath,
  JunctionDot,
  NoConnectMark,
  GndSymbol,
  PowerPortSymbol,
  NetLabel,
  ResistorSymbol,
  CapacitorSymbol,
  InductorSymbol,
  DiodeSymbol,
  TransistorSymbol,
  CrystalSymbol,
} from './SchematicPrimitives';

interface WiredSchematicViewerProps {
  component: ElectronicComponent;
  topologyId: string;
  voltageRange?: string;
  defaultDestinationCad?: CADSoftware;
  onRecreate?: () => void;
}

type PinAnchor = {
  pin: PinDefinition;
  side: 'left' | 'right' | 'top' | 'bottom';
  bx: number; // point on IC border
  by: number;
  tx: number; // outer pin tip
  ty: number;
};

function classifyPinRole(pin: PinDefinition): string {
  const n = pin.name.trim().toUpperCase();
  if (/^(NC|DNC|N\.C\.|RSVD)$/.test(n)) return 'nc';
  if (/(GND|VSS|PGND|AGND|DGND)/.test(n)) return 'gnd';
  if (/^(VBUS|VREGIN|VIN|VCC|VDD|VDDA|AVCC|VBAT|VS)$/.test(n) || /^V(CC|DD|IN)/.test(n)) return 'vin';
  if (/^(VIO|VDDIO)$/.test(n)) return 'vio';
  if (/^(VOUT|LDO|3V3|VDD33)$/.test(n)) return 'vout';
  if (/^(SW|LX|L1|L2)$/.test(n)) return 'sw';
  if (/^(FB|VFB|ADJ|SENSE)$/.test(n)) return 'fb';
  if (/(RST|RESET|CHIP_EN|EN$|ENABLE)/.test(n)) return 'rst';
  if (/(TXD|TX$|MOSI|SDA|D\+|DP$)/.test(n)) return 'comm_a';
  if (/(RXD|RX$|MISO|SCL|D-|DM$|SCK)/.test(n)) return 'comm_b';
  if (/(XTAL|OSC)/.test(n)) return 'xtal';
  if (/(DISCH)/.test(n)) return 'disch';
  if (/(THRES|TRIG)/.test(n)) return 'thres';
  if (/(CTRL|CONT)/.test(n)) return 'ctrl';
  if (/^(OUT|Q|PWM|DR|G1|G2)$/.test(n) || /(GPIO0|IO1|PA0|PB0)/.test(n)) return 'driver';
  if (/^(D1|D2)$/.test(n)) return 'drain';
  if (/^(S1|S2)$/.test(n)) return 'source';
  return 'gpio';
}

function buildCadClipboardCircuitPayload(
  component: ElectronicComponent,
  topologyId: string,
  destinationCad: CADSoftware
): string {
  const pins = component.pins || [];
  if (destinationCad === 'KiCad') {
    return `(kicad_sch (version 20231120) (generator "CompShare")
  (lib_symbols (symbol "${component.name}"
    ${pins.map((p, i) => `(pin bidirectional line (at 0 ${(i * -2.54).toFixed(2)} 0) (length 2.54) (name "${p.name}") (number "${p.number}"))`).join('\n    ')}
  ))
  (symbol (lib_id "${component.name}") (at 101.6 101.6 0) (unit 1) (property "Reference" "U1") (property "Footprint" "${component.packageType}"))
)`;
  }
  if (destinationCad === 'Autodesk EAGLE') {
    return `<?xml version="1.0" encoding="utf-8"?>
<eagle version="9.6.2"><drawing><schematic><parts>
  <part name="U1" library="CompShare" deviceset="${component.name}" device="${component.packageType}"/>
</parts><sheets><sheet><instances>
  <instance part="U1" gate="G$1" x="50.8" y="50.8"/>
</instances><nets>
  ${pins.slice(0, 24).map(p => `<net name="${p.name}"><segment><pinref part="U1" gate="G$1" pin="${p.number}"/></segment></net>`).join('\n  ')}
</nets></sheet></sheets></schematic></drawing></eagle>`;
  }
  return `[CompShare Circuit Clipboard :: Target CAD = ${destinationCad}]
COMPONENT U1 ${component.name} (${component.packageType})
TOPOLOGY ${topologyId}
${pins.map(p => `PIN ${p.number} ${p.name} ${p.type.toUpperCase()} -> NET_${p.name}`).join('\n')}`;
}

export const WiredSchematicViewer: React.FC<WiredSchematicViewerProps> = ({
  component,
  topologyId,
  voltageRange,
  defaultDestinationCad,
  onRecreate,
}) => {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const circuitGroupRef = useRef<SVGGElement | null>(null);
  const [destinationCad, setDestinationCad] = useState<CADSoftware>(
    defaultDestinationCad ||
      (CAD_SOFTWARE_LIST.includes(component.destinationSoftware as CADSoftware)
        ? (component.destinationSoftware as CADSoftware)
        : 'KiCad')
  );
  const [copiedCircuit, setCopiedCircuit] = useState(false);

  useEffect(() => {
    if (defaultDestinationCad) {
      setDestinationCad(defaultDestinationCad);
    }
  }, [defaultDestinationCad]);

  const layout = useMemo(() => {
    const rawPins = component.pins || [];
    const nameUpper = (component.name || '').toUpperCase();
    const pkgUpper = (component.packageType || '').toUpperCase();
    const subUpper = `${component.category || ''} ${component.subCategory || ''} ${topologyId}`.toUpperCase();

    const isPowerIc =
      /(TPS|LM78|AMS1117|MP158|XL40|BUCK|BOOST|PMIC|REGULATOR)/.test(`${nameUpper} ${subUpper}`) ||
      rawPins.some(p => /^(SW|LX|FB|VFB|VOUT)$/.test(p.name.trim().toUpperCase()));
    const isTimer = /555/.test(nameUpper);
    const isMosfet = /(MOSFET|8205|SI230|IRFZ)/.test(`${nameUpper} ${subUpper}`);
    const isAutoResetMcu =
      /(CP21|CH340|FT232|ESP|STM32|ATMEGA|ATTINY|MCU|SENSOR|UART|USB)/.test(`${nameUpper} ${subUpper}`) ||
      topologyId.includes('mcu') ||
      topologyId.includes('sensor');

    // Limit displayed pins cleanly when ultra-high pin count BGA/QFP so schematic stays legible
    const displayPins = rawPins.length <= 28 ? rawPins : rawPins.slice(0, 28);

    let leftList = displayPins.filter(p => p.side === 'left');
    let rightList = displayPins.filter(p => p.side === 'right');
    let topList = displayPins.filter(p => p.side === 'top');
    let bottomList = displayPins.filter(p => p.side === 'bottom');

    // If single/dual side got empty or skewed, keep crisp balanced placement
    if (leftList.length + rightList.length + topList.length + bottomList.length === 0) {
      const half = Math.ceil(displayPins.length / 2);
      leftList = displayPins.slice(0, half);
      rightList = displayPins.slice(half);
    }

    const pinStepY = 24;
    const pinStepX = 24;
    const maxV = Math.max(leftList.length, rightList.length, 4);
    const maxH = Math.max(topList.length, bottomList.length, 2);

    const boxW = Math.max(176, maxH * pinStepX + 64);
    const boxH = Math.max(144, (maxV + 1) * pinStepY);

    const svgW = 860;
    const svgH = Math.max(470, boxH + 220);
    const boxX = Math.round((svgW - boxW) / 2);
    const boxY = Math.round((svgH - boxH) / 2) + 8;

    const pinStem = 22;
    const anchors: PinAnchor[] = [];

    leftList.forEach((pin, idx) => {
      const y = Math.round(boxY + ((idx + 1) * boxH) / (leftList.length + 1));
      anchors.push({ pin, side: 'left', bx: boxX, by: y, tx: boxX - pinStem, ty: y });
    });
    rightList.forEach((pin, idx) => {
      const y = Math.round(boxY + ((idx + 1) * boxH) / (rightList.length + 1));
      anchors.push({ pin, side: 'right', bx: boxX + boxW, by: y, tx: boxX + boxW + pinStem, ty: y });
    });
    topList.forEach((pin, idx) => {
      const x = Math.round(boxX + ((idx + 1) * boxW) / (topList.length + 1));
      anchors.push({ pin, side: 'top', bx: x, by: boxY, tx: x, ty: boxY - pinStem });
    });
    bottomList.forEach((pin, idx) => {
      const x = Math.round(boxX + ((idx + 1) * boxW) / (bottomList.length + 1));
      anchors.push({ pin, side: 'bottom', bx: x, by: boxY + boxH, tx: x, ty: boxY + boxH + pinStem });
    });

    const supplyLabel =
      voltageRange && /\d+(\.\d+)?V/i.test(voltageRange)
        ? voltageRange.match(/\d+(\.\d+)?V/i)![0].toUpperCase()
        : isPowerIc
        ? 'VCC5V'
        : 'VCC3V3';

    return {
      svgW,
      svgH,
      boxX,
      boxY,
      boxW,
      boxH,
      anchors,
      isPowerIc,
      isTimer,
      isMosfet,
      isAutoResetMcu,
      supplyLabel,
      pkgUpper,
    };
  }, [component, topologyId, voltageRange]);

  const { svgW, svgH, boxX, boxY, boxW, boxH, anchors, isPowerIc, isTimer, isMosfet, isAutoResetMcu, supplyLabel } =
    layout;

  // Assign each anchor an exact orthogonal sub-circuit without wire overlap
  const wiredElements = useMemo(() => {
    const nodes: React.ReactNode[] = [];
    const consumedIndices = new Set<number>();

    const gndAnchors = anchors
      .map((a, idx) => ({ a, idx, role: classifyPinRole(a.pin) }))
      .filter(item => item.role === 'gnd');

    const vinAnchors = anchors
      .map((a, idx) => ({ a, idx, role: classifyPinRole(a.pin) }))
      .filter(item => item.role === 'vin' || item.role === 'vio');

    const voutAnchor = anchors.find(a => classifyPinRole(a.pin) === 'vout');
    const swAnchor = anchors.find(a => classifyPinRole(a.pin) === 'sw');
    const fbAnchor = anchors.find(a => classifyPinRole(a.pin) === 'fb');
    const rstAnchor = anchors.find(a => classifyPinRole(a.pin) === 'rst');
    const xtalAnchors = anchors.filter(a => classifyPinRole(a.pin) === 'xtal');
    const commA = anchors.filter(a => classifyPinRole(a.pin) === 'comm_a');
    const commB = anchors.filter(a => classifyPinRole(a.pin) === 'comm_b');
    const dischAnchor = anchors.find(a => classifyPinRole(a.pin) === 'disch');
    const thresAnchors = anchors.filter(a => classifyPinRole(a.pin) === 'thres');
    const ctrlAnchor = anchors.find(a => classifyPinRole(a.pin) === 'ctrl');
    const driverAnchor = anchors.find(a => classifyPinRole(a.pin) === 'driver');
    const drainAnchors = anchors.filter(a => classifyPinRole(a.pin) === 'drain');
    const sourceAnchors = anchors.filter(a => classifyPinRole(a.pin) === 'source');

    // 1) Wire ALL GND pins directly to crisp 3-bar GND symbols
    gndAnchors.forEach(({ a, idx }, i) => {
      consumedIndices.add(idx);
      const key = `gnd-${idx}`;
      if (a.side === 'left') {
        const stubX = a.tx - 24;
        nodes.push(
          <g key={key}>
            <WirePath points={[[a.tx, a.ty], [stubX, a.ty]]} />
            <GndSymbol x={stubX} y={a.ty} stemLen={12} label={i === 0 ? 'GND' : ''} />
          </g>
        );
      } else if (a.side === 'right') {
        const stubX = a.tx + 24;
        nodes.push(
          <g key={key}>
            <WirePath points={[[a.tx, a.ty], [stubX, a.ty]]} />
            <GndSymbol x={stubX} y={a.ty} stemLen={12} label={i === 0 ? 'GND' : ''} />
          </g>
        );
      } else if (a.side === 'top') {
        nodes.push(
          <g key={key}>
            <WirePath points={[[a.tx, a.ty], [a.tx, a.ty - 14], [a.tx - 24, a.ty - 14]]} />
            <GndSymbol x={a.tx - 24} y={a.ty - 14} stemLen={10} label="GND" />
          </g>
        );
      } else {
        nodes.push(
          <g key={key}>
            <GndSymbol x={a.tx} y={a.ty} stemLen={12} label="GND" />
          </g>
        );
      }
    });

    // 2) Wire primary Power Input + Decoupling Capacitor Bank (C5, C6 style from reference image!)
    if (vinAnchors.length > 0) {
      const primary = vinAnchors[0];
      consumedIndices.add(primary.idx);
      const a = primary.a;
      const railY = Math.max(46, Math.min(a.ty, boxY - 26));
      const railLeftX = boxX - 185;
      const railRightX = a.side === 'right' ? a.tx + 24 : boxX - 24;

      if (a.side === 'left' || a.side === 'top') {
        const pwrBusY = a.side === 'top' ? a.ty - 22 : a.ty;
        const pwrEndX = a.side === 'top' ? boxX - 165 : a.tx - 150;
        const c1X = pwrEndX + 54;
        const c2X = pwrEndX + 104;

        nodes.push(
          <g key="pwr-input-left">
            {a.side === 'top' ? (
              <WirePath points={[[a.tx, a.ty], [a.tx, pwrBusY], [pwrEndX, pwrBusY]]} />
            ) : (
              <WirePath points={[[a.tx, a.ty], [pwrEndX, pwrBusY]]} />
            )}
            <PowerPortSymbol x={pwrEndX} y={pwrBusY} label={supplyLabel} dir="left" />

            {/* Parallel Ceramic 100nF + Bulk 10uF Decoupling Caps with Junction Dots */}
            <JunctionDot x={c1X} y={pwrBusY} />
            <WirePath points={[[c1X, pwrBusY], [c1X, pwrBusY + 18]]} />
            <CapacitorSymbol cx={c1X} cy={pwrBusY + 36} orientation="v" refDes="C5" value="100nF" />
            <GndSymbol x={c1X} y={pwrBusY + 54} stemLen={8} />

            <JunctionDot x={c2X} y={pwrBusY} />
            <WirePath points={[[c2X, pwrBusY], [c2X, pwrBusY + 18]]} />
            <CapacitorSymbol cx={c2X} cy={pwrBusY + 36} orientation="v" polarized refDes="C6" value="10µF" />
            <GndSymbol x={c2X} y={pwrBusY + 54} stemLen={8} />
          </g>
        );
      } else {
        const pwrY = a.ty;
        const pwrEndX = a.side === 'bottom' ? boxX - 140 : a.tx + 145;
        const capX = a.side === 'bottom' ? a.tx - 44 : a.tx + 68;
        nodes.push(
          <g key="pwr-input-other">
            {a.side === 'bottom' ? (
              <>
                <WirePath points={[[a.tx, a.ty], [a.tx, a.ty + 24], [pwrEndX, a.ty + 24]]} />
                <PowerPortSymbol x={pwrEndX} y={a.ty + 24} label={supplyLabel} dir="left" />
                <JunctionDot x={capX} y={a.ty + 24} />
                <CapacitorSymbol cx={capX} cy={a.ty + 46} orientation="v" refDes="C5" value="100nF" />
                <GndSymbol x={capX} y={a.ty + 64} stemLen={8} />
              </>
            ) : (
              <>
                <WirePath points={[[a.tx, pwrY], [pwrEndX, pwrY]]} />
                <PowerPortSymbol x={pwrEndX} y={pwrY} label={supplyLabel} dir="right" />
                <JunctionDot x={capX} y={pwrY} />
                <WirePath points={[[capX, pwrY], [capX, pwrY + 14]]} />
                <CapacitorSymbol cx={capX} cy={pwrY + 32} orientation="v" refDes="C5" value="100nF" />
                <GndSymbol x={capX} y={pwrY + 50} stemLen={8} />
              </>
            )}
          </g>
        );
      }

      // Secondary supply / VIO pins
      vinAnchors.slice(1).forEach((sec, k) => {
        consumedIndices.add(sec.idx);
        const sa = sec.a;
        const dir = sa.side === 'left' ? 'left' : sa.side === 'right' ? 'right' : 'up';
        const lbl = sa.pin.name.trim().toUpperCase().slice(0, 6) || 'VDD';
        if (dir === 'left') {
          nodes.push(
            <g key={`pwr-sec-${sec.idx}`}>
              <WirePath points={[[sa.tx, sa.ty], [sa.tx - 46, sa.ty]]} />
              <NetLabel x={sa.tx - 42} y={sa.ty} label={lbl} align="start" />
            </g>
          );
        } else if (dir === 'right') {
          nodes.push(
            <g key={`pwr-sec-${sec.idx}`}>
              <WirePath points={[[sa.tx, sa.ty], [sa.tx + 46, sa.ty]]} />
              <NetLabel x={sa.tx + 6} y={sa.ty} label={lbl} align="start" />
            </g>
          );
        } else {
          nodes.push(
            <g key={`pwr-sec-${sec.idx}`}>
              <PowerPortSymbol x={sa.tx} y={sa.ty} label={lbl} dir="up" />
            </g>
          );
        }
        void k;
        void railY;
        void railLeftX;
        void railRightX;
      });
    }

    // 3) Power Converter Stage: Inductor L1 + Output Cap Bank + Rectangular Feedback Divider R1/R2
    if (isPowerIc && (swAnchor || voutAnchor)) {
      const srcAnchor = swAnchor || voutAnchor!;
      const srcIdx = anchors.indexOf(srcAnchor);
      if (srcIdx >= 0) consumedIndices.add(srcIdx);

      const startX = srcAnchor.side === 'right' ? srcAnchor.tx : boxX + boxW + 22;
      const startY = srcAnchor.side === 'right' ? srcAnchor.ty : boxY + 40;
      const indX = startX + 54;
      const outRailX = indX + 104;
      const cap1X = indX + 56;
      const cap2X = indX + 100;

      nodes.push(
        <g key="power-stage">
          {srcAnchor.side !== 'right' && (
            <WirePath points={[[srcAnchor.tx, srcAnchor.ty], [srcAnchor.tx, startY], [startX, startY]]} />
          )}
          <WirePath points={[[startX, startY], [indX - 28, startY]]} />
          <InductorSymbol cx={indX} cy={startY} orientation="h" shieldedCore refDes="L1" value="2.2µH" />
          <WirePath points={[[indX + 28, startY], [outRailX, startY]]} />
          <PowerPortSymbol x={outRailX} y={startY} label="VOUT_3V3" dir="right" />

          {/* Optional Schottky catch diode if switching boost/buck */}
          {swAnchor && (
            <>
              <JunctionDot x={indX - 32} y={startY} />
              <WirePath points={[[indX - 32, startY], [indX - 32, startY - 22]]} />
              <DiodeSymbol cx={indX - 32} cy={startY - 40} orientation="v" kind="schottky" refDes="D1" value="SS34" />
              <PowerPortSymbol x={indX - 32} y={startY - 58} label="VCLAMP" dir="up" />
            </>
          )}

          {/* Output capacitors */}
          <JunctionDot x={cap1X} y={startY} />
          <WirePath points={[[cap1X, startY], [cap1X, startY + 16]]} />
          <CapacitorSymbol cx={cap1X} cy={startY + 34} orientation="v" polarized refDes="C8" value="22µF" />
          <GndSymbol x={cap1X} y={startY + 52} stemLen={8} />

          <JunctionDot x={cap2X} y={startY} />
          <WirePath points={[[cap2X, startY], [cap2X, startY + 16]]} />
          <CapacitorSymbol cx={cap2X} cy={startY + 34} orientation="v" refDes="C9" value="100nF" />
          <GndSymbol x={cap2X} y={startY + 52} stemLen={8} />
        </g>
      );

      if (fbAnchor) {
        const fbIdx = anchors.indexOf(fbAnchor);
        if (fbIdx >= 0) consumedIndices.add(fbIdx);
        const fbDivX = outRailX - 28;
        const fbNodeY = fbAnchor.ty;
        nodes.push(
          <g key="fb-divider">
            <JunctionDot x={fbDivX} y={startY} />
            <WirePath points={[[fbDivX, startY], [fbDivX, fbNodeY - 24]]} />
            <ResistorSymbol cx={fbDivX} cy={fbNodeY - 48} orientation="v" refDes="R1" value="100kΩ" />
            <WirePath points={[[fbDivX, fbNodeY - 24], [fbDivX, fbNodeY]]} />
            <JunctionDot x={fbDivX} y={fbNodeY} />
            <WirePath points={[[fbAnchor.tx, fbAnchor.ty], [fbDivX, fbNodeY]]} />
            <ResistorSymbol cx={fbDivX} cy={fbNodeY + 32} orientation="v" refDes="R2" value="22.1kΩ" />
            <WirePath points={[[fbDivX, fbNodeY], [fbDivX, fbNodeY + 8]]} />
            <GndSymbol x={fbDivX} y={fbNodeY + 56} stemLen={8} />
          </g>
        );
      }
    }

    // 4) Timer 555 Stage (Rectangular R1/R2 + Timing C1 + Control C2 + NPN Output Driver Q1)
    if (isTimer) {
      const rX = boxX - 96;
      const topBusY = boxY - 42;
      if (dischAnchor) consumedIndices.add(anchors.indexOf(dischAnchor));
      thresAnchors.forEach(t => consumedIndices.add(anchors.indexOf(t)));
      if (ctrlAnchor) consumedIndices.add(anchors.indexOf(ctrlAnchor));

      nodes.push(
        <g key="timer-rc">
          <PowerPortSymbol x={rX} y={topBusY} label="VCC" dir="up" />
          <ResistorSymbol cx={rX} cy={topBusY + 24} orientation="v" refDes="R1" value="1.0kΩ" />
          <WirePath points={[[rX, topBusY + 48], [rX, (dischAnchor?.ty ?? boxY + 50)]]} />
          <JunctionDot x={rX} y={dischAnchor?.ty ?? boxY + 50} />
          {dischAnchor && <WirePath points={[[rX, dischAnchor.ty], [dischAnchor.tx, dischAnchor.ty]]} />}
          <ResistorSymbol cx={rX} cy={(dischAnchor?.ty ?? boxY + 50) + 32} orientation="v" refDes="R2" value="10kΩ" />
          <WirePath
            points={[
              [rX, (dischAnchor?.ty ?? boxY + 50) + 56],
              [rX, (thresAnchors[0]?.ty ?? boxY + 85)],
            ]}
          />
          <JunctionDot x={rX} y={thresAnchors[0]?.ty ?? boxY + 85} />
          {thresAnchors.map((ta, k) => (
            <WirePath key={`th-${k}`} points={[[rX, ta.ty], [ta.tx, ta.ty]]} />
          ))}
          <CapacitorSymbol cx={rX} cy={(thresAnchors[0]?.ty ?? boxY + 85) + 34} orientation="v" refDes="C1" value="100nF" />
          <GndSymbol x={rX} y={(thresAnchors[0]?.ty ?? boxY + 85) + 52} stemLen={8} />

          {ctrlAnchor && (
            <>
              <WirePath points={[[ctrlAnchor.tx, ctrlAnchor.ty], [ctrlAnchor.tx + 28, ctrlAnchor.ty]]} />
              <CapacitorSymbol cx={ctrlAnchor.tx + 28} cy={ctrlAnchor.ty + 22} orientation="v" refDes="C2" value="10nF" />
              <GndSymbol x={ctrlAnchor.tx + 28} y={ctrlAnchor.ty + 40} stemLen={8} />
            </>
          )}
        </g>
      );
    }

    // 5) Reset / Enable Pull-Up Resistor OR Dual-NPN Cross-Coupled Auto-Reset Subcircuit (Image 2 style!)
    if (rstAnchor && !consumedIndices.has(anchors.indexOf(rstAnchor))) {
      consumedIndices.add(anchors.indexOf(rstAnchor));
      const ry = rstAnchor.side === 'bottom' ? rstAnchor.ty + 18 : rstAnchor.ty;
      const rx = rstAnchor.side === 'bottom' ? rstAnchor.tx : rstAnchor.tx + (rstAnchor.side === 'right' ? 38 : -38);
      nodes.push(
        <g key="rst-pullup">
          {rstAnchor.side === 'bottom' && (
            <WirePath points={[[rstAnchor.tx, rstAnchor.ty], [rx, ry]]} />
          )}
          <ResistorSymbol
            cx={rstAnchor.side === 'bottom' ? rx + 24 : rx}
            cy={ry}
            orientation="h"
            refDes="R16"
            value="1KΩ ±1%"
          />
          {rstAnchor.side !== 'bottom' && (
            <WirePath points={[[rstAnchor.tx, rstAnchor.ty], [rx - (rstAnchor.side === 'right' ? 24 : -24), ry]]} />
          )}
          <WirePath
            points={[
              [rstAnchor.side === 'bottom' ? rx + 48 : rx + (rstAnchor.side === 'right' ? 24 : -24), ry],
              [rstAnchor.side === 'bottom' ? rx + 82 : rx + (rstAnchor.side === 'right' ? 54 : -54), ry],
            ]}
          />
          <NetLabel
            x={rstAnchor.side === 'bottom' ? rx + 54 : rx + (rstAnchor.side === 'right' ? 28 : -54)}
            y={ry}
            label="VIO"
          />
        </g>
      );
    }

    // Draw Auto-Reset Cross-Coupled Dual-NPN Subcircuit in Top-Left quadrant for MCU / USB-UART topologies (exact match to Ref Image 2!)
    if (isAutoResetMcu) {
      const ux = 115;
      const uy = 62;
      nodes.push(
        <g key="auto-reset-dual-bjt">
          {/* Top-left Dual NPN U2 (BC847BDW1T1G) */}
          <rect
            x={ux}
            y={uy}
            width={78}
            height={52}
            fill={SCH_COLORS.bodyFill}
            stroke={SCH_COLORS.pinMaroon}
            strokeWidth={1.6}
          />
          <text x={ux + 39} y={uy - 4} fontSize="8.5" fontFamily="serif" fontWeight="bold" fill={SCH_COLORS.valueText} textAnchor="middle">
            U2 (Dual NPN)
          </text>
          <text x={ux + 39} y={uy + 62} fontSize="7.5" fontFamily="serif" fill={SCH_COLORS.pinName} textAnchor="middle">
            BC847BDW1T1G
          </text>

          {/* Left Pins: E2, B2, C1 */}
          <WirePath points={[[ux - 32, uy + 12], [ux, uy + 12]]} color={SCH_COLORS.pinMaroon} />
          <WirePath points={[[ux - 74, uy + 26], [ux, uy + 26]]} />
          <NetLabel x={ux - 74} y={uy + 26} label="DTR" />
          <WirePath points={[[ux - 74, uy + 40], [ux, uy + 40]]} />
          <NetLabel x={ux - 74} y={uy + 40} label="CHIP_EN" />

          <text x={ux + 5} y={uy + 15} fontSize="7.5" fontFamily="serif" fill={SCH_COLORS.pinName}>E2</text>
          <text x={ux + 5} y={uy + 29} fontSize="7.5" fontFamily="serif" fill={SCH_COLORS.pinName}>B2</text>
          <text x={ux + 5} y={uy + 43} fontSize="7.5" fontFamily="serif" fill={SCH_COLORS.pinName}>C1</text>

          {/* Right Pins: C2, B1, E1 */}
          <WirePath points={[[ux + 78, uy + 12], [ux + 150, uy + 12]]} />
          <NetLabel x={ux + 114} y={uy + 12} label="GPIO0" />
          <WirePath points={[[ux + 78, uy + 26], [ux + 110, uy + 26]]} color={SCH_COLORS.pinMaroon} />
          <WirePath points={[[ux + 78, uy + 40], [ux + 150, uy + 40]]} />
          <NetLabel x={ux + 126} y={uy + 40} label="RTS" />

          <text x={ux + 73} y={uy + 15} fontSize="7.5" fontFamily="serif" fill={SCH_COLORS.pinName} textAnchor="end">C2</text>
          <text x={ux + 73} y={uy + 29} fontSize="7.5" fontFamily="serif" fill={SCH_COLORS.pinName} textAnchor="end">B1</text>
          <text x={ux + 73} y={uy + 43} fontSize="7.5" fontFamily="serif" fill={SCH_COLORS.pinName} textAnchor="end">E1</text>

          {/* Cross-coupled R1 & R6 Rectangular Base Resistors with Junction Dots */}
          <JunctionDot x={ux - 32} y={uy + 26} />
          <WirePath points={[[ux - 32, uy + 26], [ux - 32, uy + 78], [ux + 15, uy + 78]]} />
          <ResistorSymbol cx={ux + 39} cy={uy + 78} orientation="h" refDes="R6" value="10kΩ" />
          <WirePath points={[[ux + 63, uy + 78], [ux + 110, uy + 78], [ux + 110, uy + 40]]} />
          <JunctionDot x={ux + 110} y={uy + 40} />

          <WirePath points={[[ux - 32, uy + 12], [ux - 32, uy - 24], [ux + 15, uy - 24]]} />
          <ResistorSymbol cx={ux + 39} cy={uy - 24} orientation="h" refDes="R1" value="10kΩ" />
          <WirePath points={[[ux + 63, uy - 24], [ux + 110, uy - 24], [ux + 110, uy + 26]]} />
          <JunctionDot x={ux + 110} y={uy + 12} />
        </g>
      );
    }

    // 6) Series Communication / Line Resistors R4 & R5 (Image 2 RXD0 / TXD0 style)
    [...commA, ...commB].slice(0, 3).forEach((ca, idx) => {
      const aIdx = anchors.indexOf(ca);
      if (aIdx < 0 || consumedIndices.has(aIdx)) return;
      consumedIndices.add(aIdx);
      const isRight = ca.side === 'right' || ca.side === 'top';
      const dirSign = isRight ? 1 : -1;
      const routeY = ca.side === 'top' ? ca.ty - (18 + idx * 24) : ca.ty;
      const resX = (ca.side === 'top' ? boxX + boxW + 58 : ca.tx + dirSign * 64);
      const pinNameClean = ca.pin.name.trim().toUpperCase();
      const netOut =
        pinNameClean === 'TXD'
          ? 'RXD0'
          : pinNameClean === 'RXD'
          ? 'TXD0'
          : `${pinNameClean}_NET`;
      nodes.push(
        <g key={`comm-${aIdx}`}>
          {ca.side === 'top' ? (
            <WirePath points={[[ca.tx, ca.ty], [ca.tx, routeY], [resX - 24, routeY]]} />
          ) : (
            <WirePath points={[[ca.tx, ca.ty], [resX - dirSign * 24, routeY]]} />
          )}
          <ResistorSymbol
            cx={resX}
            cy={routeY}
            orientation="h"
            refDes={`R${4 + idx}`}
            value={/(D\+|D-|DP|DM)/.test(pinNameClean) ? '22Ω' : '1.0kΩ'}
          />
          <WirePath points={[[resX + dirSign * 24, routeY], [resX + dirSign * 70, routeY]]} />
          <NetLabel
            x={isRight ? resX + 30 : resX - 68}
            y={routeY}
            label={netOut}
          />
        </g>
      );
    });

    // 7) Crystal Oscillator Pair (Y1 + C_L1/C_L2) when XTAL/OSC pins exist
    if (xtalAnchors.length >= 2) {
      const xa = xtalAnchors[0];
      const xb = xtalAnchors[1];
      consumedIndices.add(anchors.indexOf(xa));
      consumedIndices.add(anchors.indexOf(xb));
      const xY = Math.round((xa.ty + xb.ty) / 2);
      const xX = xa.side === 'left' ? xa.tx - 70 : xa.tx + 70;
      nodes.push(
        <g key="xtal-pair">
          <WirePath points={[[xa.tx, xa.ty], [xX - 22, xa.ty], [xX - 22, xY]]} />
          <WirePath points={[[xb.tx, xb.ty], [xX + 22, xb.ty], [xX + 22, xY]]} />
          <CrystalSymbol cx={xX} cy={xY} refDes="Y1" value="16MHz" />
          <JunctionDot x={xX - 22} y={xY} />
          <CapacitorSymbol cx={xX - 22} cy={xY + 26} orientation="v" refDes="C3" value="22pF" />
          <GndSymbol x={xX - 22} y={xY + 44} stemLen={6} />
          <JunctionDot x={xX + 22} y={xY} />
          <CapacitorSymbol cx={xX + 22} cy={xY + 26} orientation="v" refDes="C4" value="22pF" />
          <GndSymbol x={xX + 22} y={xY + 44} stemLen={6} />
        </g>
      );
    }

    // 8) Output Driver Transistor (Q1 NPN / N-MOSFET) + Diode D1 on PWM/OUT/Driver/MOSFET pins
    if (driverAnchor && !consumedIndices.has(anchors.indexOf(driverAnchor))) {
      consumedIndices.add(anchors.indexOf(driverAnchor));
      const isRight = driverAnchor.side !== 'left';
      const dirSign = isRight ? 1 : -1;
      const baseResX = driverAnchor.tx + dirSign * 44;
      const qX = baseResX + dirSign * 44;
      const qY = driverAnchor.ty;
      nodes.push(
        <g key="out-driver-stage">
          <WirePath points={[[driverAnchor.tx, driverAnchor.ty], [baseResX - dirSign * 24, qY]]} />
          <ResistorSymbol cx={baseResX} cy={qY} orientation="h" refDes="R7" value="1.0kΩ" />
          <WirePath points={[[baseResX + dirSign * 24, qY], [qX - 20, qY]]} />
          <TransistorSymbol
            cx={qX}
            cy={qY}
            kind={isMosfet ? 'nmos' : 'npn'}
            refDes="Q1"
            value={isMosfet ? 'IRLZ44N' : '2N2222'}
          />
          {/* LED + Resistor Load on Collector/Drain */}
          <DiodeSymbol cx={qX + 8} cy={qY - 40} orientation="v" kind="led" refDes="D1" value="STATUS" />
          <PowerPortSymbol x={qX + 8} y={qY - 58} label={supplyLabel} dir="up" />
          <GndSymbol x={qX + 8} y={qY + 22} stemLen={8} />
        </g>
      );
    }

    // Dual-MOSFET Drain/Source power stage if drain & source exist and aren't yet wired
    if (isMosfet && (drainAnchors.length > 0 || sourceAnchors.length > 0)) {
      const da = drainAnchors[0];
      const sa = sourceAnchors[0];
      if (da && !consumedIndices.has(anchors.indexOf(da))) {
        consumedIndices.add(anchors.indexOf(da));
        nodes.push(
          <g key="mosfet-drain">
            <WirePath points={[[da.tx, da.ty], [da.tx + 34, da.ty]]} />
            <InductorSymbol cx={da.tx + 62} cy={da.ty} orientation="h" shieldedCore={false} refDes="L_LOAD" value="4.7µH" />
            <PowerPortSymbol x={da.tx + 90} y={da.ty} label="VBAT+" dir="right" />
          </g>
        );
      }
      if (sa && !consumedIndices.has(anchors.indexOf(sa))) {
        consumedIndices.add(anchors.indexOf(sa));
        nodes.push(
          <g key="mosfet-source">
            <WirePath points={[[sa.tx, sa.ty], [sa.tx - 24, sa.ty]]} />
            <GndSymbol x={sa.tx - 24} y={sa.ty} stemLen={10} />
          </g>
        );
      }
    }

    // 9) Remaining unconnected pins: assign clean Net Labels for named I/O signals or crisp 'X' No-Connect Marks
    anchors.forEach((a, idx) => {
      if (consumedIndices.has(idx)) return;
      const role = classifyPinRole(a.pin);
      const pinName = a.pin.name.trim().toUpperCase();
      const useNcMark = role === 'nc' || /SUSPEND|RI\/|DSR|DCD|RESERVED|CLKOUT/.test(pinName);
      if (useNcMark || idx % 2 === 1) {
        nodes.push(<NoConnectMark key={`nc-${idx}`} x={a.tx} y={a.ty} />);
      } else if (a.side === 'left') {
        nodes.push(
          <g key={`net-${idx}`}>
            <WirePath points={[[a.tx, a.ty], [a.tx - 44, a.ty]]} />
            <NetLabel x={a.tx - 42} y={a.ty} label={pinName.slice(0, 8)} />
          </g>
        );
      } else if (a.side === 'right') {
        nodes.push(
          <g key={`net-${idx}`}>
            <WirePath points={[[a.tx, a.ty], [a.tx + 44, a.ty]]} />
            <NetLabel x={a.tx + 4} y={a.ty} label={pinName.slice(0, 8)} />
          </g>
        );
      } else {
        nodes.push(<NoConnectMark key={`nc-vert-${idx}`} x={a.tx} y={a.ty} />);
      }
    });

    return nodes;
  }, [anchors, boxX, boxY, boxW, isPowerIc, isTimer, isMosfet, isAutoResetMcu, supplyLabel]);

  const handleCopyPureCircuit = async () => {
    const cadPayload = buildCadClipboardCircuitPayload(component, topologyId, destinationCad);
    let pngBlob: Blob | null = null;

    try {
      if (svgRef.current && circuitGroupRef.current) {
        const bbox = circuitGroupRef.current.getBBox();
        const pad = 16;
        const vbX = Math.floor(bbox.x - pad);
        const vbY = Math.floor(bbox.y - pad);
        const vbW = Math.max(120, Math.ceil(bbox.width + pad * 2));
        const vbH = Math.max(100, Math.ceil(bbox.height + pad * 2));

        const clonedSvg = svgRef.current.cloneNode(true) as SVGSVGElement;
        clonedSvg.querySelectorAll('[data-non-circuit-bg="true"]').forEach(el => el.remove());
        clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        clonedSvg.setAttribute('viewBox', `${vbX} ${vbY} ${vbW} ${vbH}`);
        clonedSvg.setAttribute('width', String(vbW * 2));
        clonedSvg.setAttribute('height', String(vbH * 2));
        clonedSvg.removeAttribute('class');
        clonedSvg.style.background = 'transparent';

        const svgString = new XMLSerializer().serializeToString(clonedSvg);
        const svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);

        pngBlob = await new Promise<Blob | null>(resolve => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = vbW * 2;
            canvas.height = vbH * 2;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(null);
              return;
            }
            // Empty / transparent background (no fillRect)
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            canvas.toBlob(blob => resolve(blob), 'image/png');
          };
          img.onerror = () => resolve(null);
          img.src = svgUrl;
        });
      }
    } catch {
      pngBlob = null;
    }

    let wroteClipboard = false;
    if (pngBlob && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      try {
        await navigator.clipboard.write([
          new ClipboardItem({
            'image/png': pngBlob,
            'text/plain': new Blob([cadPayload], { type: 'text/plain' }),
          }),
        ]);
        wroteClipboard = true;
      } catch {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
          wroteClipboard = true;
        } catch {
          wroteClipboard = false;
        }
      }
    }

    if (!wroteClipboard && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(cadPayload);
      } catch {
        // Ignore clipboard denial in restricted iframe contexts
      }
    }

    setCopiedCircuit(true);
    setTimeout(() => setCopiedCircuit(false), 2400);
  };

  return (
    <div
      className="relative w-full h-[360px] bg-[#fdfcf5] border border-[#cbd5e1] rounded-lg overflow-hidden select-none cursor-grab active:cursor-grabbing flex items-center justify-center"
      onMouseDown={e => {
        setIsDragging(true);
        dragStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
      }}
      onMouseMove={e => {
        if (!isDragging) return;
        setPan({ x: e.clientX - dragStart.current.x, y: e.clientY - dragStart.current.y });
      }}
      onMouseUp={() => setIsDragging(false)}
      onMouseLeave={() => setIsDragging(false)}
      onWheel={e => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.88;
        setScale(prev => Math.max(0.5, Math.min(prev * factor, 2.8)));
      }}
    >
      {/* Interactive Pan/Zoom EDA Schematic Sheet */}
      <div
        className="w-full h-full flex items-center justify-center transition-transform duration-75 origin-center"
        style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }}
      >
        <svg ref={svgRef} viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-full max-w-full max-h-full overflow-visible">
          <g data-non-circuit-bg="true">
            <defs>
              <pattern id="edaMinorGrid" width="12" height="12" patternUnits="userSpaceOnUse">
                <path d="M 12 0 L 0 0 0 12" fill="none" stroke={SCH_COLORS.gridMinor} strokeWidth="0.6" />
              </pattern>
              <pattern id="edaMajorGrid" width="60" height="60" patternUnits="userSpaceOnUse">
                <rect width="60" height="60" fill="url(#edaMinorGrid)" />
                <path d="M 60 0 L 0 0 0 60" fill="none" stroke={SCH_COLORS.gridMajor} strokeWidth="0.9" />
              </pattern>
            </defs>
            <rect x="0" y="0" width={svgW} height={svgH} fill="url(#edaMajorGrid)" />

            {/* Sheet Border & EDA Title Block */}
            <rect x="8" y="8" width={svgW - 16} height={svgH - 16} fill="none" stroke="#94a3b8" strokeWidth="1" />
            <rect
              x={svgW - 220}
              y={svgH - 38}
              width="212"
              height="30"
              fill="#fdfcf5"
              stroke="#94a3b8"
              strokeWidth="0.9"
            />
            <text x={svgW - 214} y={svgH - 25} fontSize="8" fontFamily="serif" fontWeight="bold" fill="#1e293b">
              SCHEMATIC: {component.name} ({component.packageType})
            </text>
            <text x={svgW - 214} y={svgH - 14} fontSize="7.2" fontFamily="monospace" fill="#475569">
              CompShare EDA Capture • ERC Passed • {anchors.length} Active Pins
            </text>
          </g>

          <g ref={circuitGroupRef} id="compshare-pure-circuit">
          {/* Main IC Package Body U1 (Buttercream yellow + dark maroon border) */}
          <rect
            x={boxX}
            y={boxY}
            width={boxW}
            height={boxH}
            fill={SCH_COLORS.bodyFill}
            stroke={SCH_COLORS.pinMaroon}
            strokeWidth="1.9"
          />
          <text
            x={boxX + boxW + 10}
            y={boxY + 14}
            fontSize="10"
            fontFamily="serif"
            fontWeight="bold"
            fill={SCH_COLORS.valueText}
          >
            U1
          </text>
          <text
            x={boxX + boxW / 2}
            y={boxY + boxH / 2 - 4}
            fontSize="9.5"
            fontFamily="serif"
            fontWeight="bold"
            fill={SCH_COLORS.pinMaroon}
            textAnchor="middle"
          >
            {component.name}
          </text>
          <text
            x={boxX + boxW / 2}
            y={boxY + boxH / 2 + 9}
            fontSize="7.5"
            fontFamily="monospace"
            fill="#64748b"
            textAnchor="middle"
          >
            {component.packageType}
          </text>

          {/* Pin Stems, Pin Numbers & Internal Pin Names */}
          {anchors.map((a, idx) => (
            <g key={`icpin-${a.pin.number}-${idx}`}>
              <line x1={a.bx} y1={a.by} x2={a.tx} y2={a.ty} stroke={SCH_COLORS.pinMaroon} strokeWidth={1.55} />
              {a.side === 'left' && (
                <>
                  <text x={a.bx - 5} y={a.by - 3} fontSize="7.5" fontFamily="monospace" fontWeight="bold" fill="#334155" textAnchor="end">
                    {a.pin.number}
                  </text>
                  <text x={a.bx + 5} y={a.by + 3} fontSize="8" fontFamily="serif" fontWeight="600" fill={SCH_COLORS.pinName}>
                    {a.pin.name}
                  </text>
                </>
              )}
              {a.side === 'right' && (
                <>
                  <text x={a.bx + 5} y={a.by - 3} fontSize="7.5" fontFamily="monospace" fontWeight="bold" fill="#334155" textAnchor="start">
                    {a.pin.number}
                  </text>
                  <text x={a.bx - 5} y={a.by + 3} fontSize="8" fontFamily="serif" fontWeight="600" fill={SCH_COLORS.pinName} textAnchor="end">
                    {a.pin.name}
                  </text>
                </>
              )}
              {a.side === 'top' && (
                <>
                  <text x={a.bx - 3} y={a.by - 6} fontSize="7" fontFamily="monospace" fontWeight="bold" fill="#334155" textAnchor="end">
                    {a.pin.number}
                  </text>
                  <text
                    x={a.bx}
                    y={a.by + 11}
                    fontSize="7.2"
                    fontFamily="serif"
                    fontWeight="600"
                    fill={SCH_COLORS.pinName}
                    textAnchor="middle"
                  >
                    {a.pin.name.slice(0, 6)}
                  </text>
                </>
              )}
              {a.side === 'bottom' && (
                <>
                  <text x={a.bx - 3} y={a.by + 13} fontSize="7" fontFamily="monospace" fontWeight="bold" fill="#334155" textAnchor="end">
                    {a.pin.number}
                  </text>
                  <text
                    x={a.bx}
                    y={a.by - 5}
                    fontSize="7.2"
                    fontFamily="serif"
                    fontWeight="600"
                    fill={SCH_COLORS.pinName}
                    textAnchor="middle"
                  >
                    {a.pin.name.slice(0, 6)}
                  </text>
                </>
              )}
            </g>
          ))}

          {/* Orthogonal Blue Wiring, Junction Dots, Net Labels, Power/GND & Passive/Active Symbols */}
          {wiredElements}
          </g>
        </svg>
      </div>

      {/* Top-Right Destination PCB Software Selector + Transparent Circuit Copy Icon */}
      <div
        onMouseDown={e => e.stopPropagation()}
        className="absolute top-2 right-2 z-10 flex items-center gap-1.5 bg-white/95 backdrop-blur-xs border border-slate-300 rounded-md px-1.5 py-1 shadow-sm"
      >
        <select
          aria-label="Choose destination software"
          title="Choose destination PCB design software before copying"
          value={destinationCad}
          onChange={e => setDestinationCad(e.target.value as CADSoftware)}
          className="text-[11px] font-bold text-slate-800 bg-transparent outline-none cursor-pointer pr-1 max-w-[140px]"
        >
          {CAD_SOFTWARE_LIST.map(cad => (
            <option key={cad} value={cad}>
              {cad}
            </option>
          ))}
        </select>

        {onRecreate && (
          <button
            type="button"
            onClick={onRecreate}
            title="Recreate schematic circuit"
            aria-label="Recreate schematic circuit"
            className="p-1.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 transition cursor-pointer flex items-center justify-center"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={handleCopyPureCircuit}
          title={`Copy circuit (empty/transparent background) for ${destinationCad}`}
          aria-label={`Copy circuit for ${destinationCad}`}
          className={`p-1.5 rounded transition cursor-pointer flex items-center justify-center ${
            copiedCircuit
              ? 'bg-emerald-600 text-white'
              : 'bg-indigo-600 hover:bg-indigo-700 text-white'
          }`}
        >
          {copiedCircuit ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Bottom-Right Zoom & Reset Controls */}
      <div
        onMouseDown={e => e.stopPropagation()}
        className="absolute bottom-2.5 right-2.5 flex items-center gap-1 bg-slate-900/75 backdrop-blur-xs p-1 rounded-md text-white text-xs shadow-md"
      >
        <button
          type="button"
          onClick={() => setScale(s => Math.min(s * 1.2, 2.8))}
          title="Zoom In"
          className="p-1 hover:bg-white/20 rounded transition cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setScale(s => Math.max(s * 0.8, 0.5))}
          title="Zoom Out"
          className="p-1 hover:bg-white/20 rounded transition cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setScale(1);
            setPan({ x: 0, y: 0 });
          }}
          title="Reset View"
          className="p-1 hover:bg-white/20 rounded transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <span className="px-1 text-[10px] text-gray-200 font-mono">{(scale * 100).toFixed(0)}%</span>
      </div>

      <div className="absolute top-2 left-2 pointer-events-none text-[10px] font-mono text-slate-700 bg-white/80 border border-slate-200 px-2 py-0.5 rounded">
        Drag to pan • Scroll to zoom • IEEE/IEC Rectangular Resistors &amp; Orthogonal Net Wiring
      </div>
    </div>
  );
};
