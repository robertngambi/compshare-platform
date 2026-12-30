import React from 'react';

export type DiscreteSchematicSymbolKind =
  | 'resistor'
  | 'zener'
  | 'schottky'
  | 'led'
  | 'ldr'
  | 'capacitor'
  | 'cap_pol'
  | 'cap_var'
  | 'res_var'
  | 'inductor'
  | 'thermistor'
  | 'pnp_bjt'
  | 'npn_bjt'
  | 'p_mosfet'
  | 'n_mosfet';

export function resolveDiscreteSymbolKind(
  name: string,
  packageType?: string,
  subCategory?: string,
  family?: string
): DiscreteSchematicSymbolKind | null {
  const up = (name || '').toUpperCase();
  const pkg = (packageType || '').toUpperCase();
  const sub = (subCategory || '').toUpperCase();
  const fam = (family || '').toUpperCase();

  // Check transistors & MOSFETs first (avoid matching resistor/diode keywords in descriptions)
  const isMosfet = sub.includes('MOSFET') || up.includes('MOSFET') || /\b(IRF|AO34|SI23|2N700|BSS138|BSS84|IRLML|FQP|TIP|ESP8205)/.test(up);
  if (isMosfet) {
    if (sub.includes('P-CHANNEL') || sub.includes('P-CH') || up.includes('PMOS') || /\b(AO3401|SI2301|BSS84|IRF9|IRLML6402|FQP27P|BS250)/.test(up)) {
      return 'p_mosfet';
    }
    return 'n_mosfet';
  }
  const isBjt = sub.includes('BJT') || sub.includes('TRANSISTOR') || /\b(2N2222|2N3904|2N3906|2N2907|BC547|BC548|BC557|BC337|BC327|S8050|S8550|MMBT3904|MMBT3906|SS8050|SS8550|BD139|BD140|TIP41|TIP42|2SA|2SC)/.test(up);
  if (isBjt) {
    if (sub.includes('PNP') || /\b(2N3906|2N2907|BC557|BC558|BC327|S8550|MMBT3906|SS8550|BD140|TIP42|2SA)/.test(up)) {
      return 'pnp_bjt';
    }
    return 'npn_bjt';
  }

  // Optocouplers & tact switches use dedicated box diagrams below
  if (
    up.includes('4N25') || up.includes('4N26') || up.includes('VOM1271') ||
    up.includes('4N29') || up.includes('4N30') || up.includes('4N39') ||
    up.includes('4N40') || up.includes('VOH1016') || up.includes('BRT12') ||
    up.includes('BRT13') || up.startsWith('DTS-') || up.startsWith('DTSM-') ||
    up.startsWith('ITS-')
  ) {
    return null;
  }

  // Diodes & LEDs
  if (fam === 'LED' || fam === 'LED_THT' || pkg.startsWith('LED-') || /\bLED\b/.test(up) || up.startsWith('LED_')) {
    return 'led';
  }
  if (pkg.includes('ZENER') || sub.includes('ZENER') || /\b1N47\d|BZX|BZV/.test(up)) {
    return 'zener';
  }
  if (sub.includes('SCHOTTKY') || /\b(SS14|SS24|SS34|SS54|1N58|SB1\d|SB2\d|SB3\d|BAT54|BAT43|MBR)/.test(up)) {
    return 'schottky';
  }
  if (fam === 'DIODE' || fam === 'DIODE_AXIAL' || pkg.startsWith('DO-') || pkg.startsWith('SOD-') || pkg === 'SMA' || pkg === 'SMB' || pkg === 'SMC' || pkg === 'R-6' || pkg === 'P600') {
    return 'schottky';
  }

  // Variable & specialty resistors
  if (sub.includes('LDR') || sub.includes('PHOTORESIST') || /\b(LDR|GL55\d|CDS)\b/.test(up)) {
    return 'ldr';
  }
  if (sub.includes('THERMISTOR') || sub.includes('NTC') || sub.includes('PTC') || /\b(NTC|PTC|MF52|MF72|THERM)/.test(up)) {
    return 'thermistor';
  }
  if (fam === 'POT' || pkg.startsWith('POT-') || pkg.startsWith('TRIM-') || /RM065|RM063|3296|3362|WH148|POT/.test(up) || sub.includes('POTENTIOMETER') || sub.includes('TRIMMER') || sub.includes('VARIABLE RESIST')) {
    return 'res_var';
  }
  if (fam === 'RES' || fam === 'RES_AXIAL' || pkg.startsWith('RES-') || pkg.startsWith('R-AXIAL') || /^R_/.test(up)) {
    return 'resistor';
  }

  // Capacitors
  if (sub.includes('VARIABLE CAP') || sub.includes('TRIMMER CAP') || /\b(VCAP|CTZ|TRIMCAP)\b/.test(up)) {
    return 'cap_var';
  }
  if (fam === 'CAP_POL' || fam === 'CAP_TANT' || fam === 'CAP_ALU' || pkg.startsWith('CAP-ELEC') || pkg.startsWith('CAP-ALU') || pkg.startsWith('TANT-') || up.startsWith('TANT_') || up.startsWith('C_ALU_')) {
    return 'cap_pol';
  }
  if (fam === 'CAP' || fam === 'CAP_DISK' || fam === 'CAP_CBB21' || pkg.startsWith('CAP-') || pkg.startsWith('CBB21') || pkg.startsWith('CBB22') || /^C_/.test(up)) {
    return 'capacitor';
  }

  // Inductors (common + drum + toroid + molded)
  if (
    fam === 'IND' || fam === 'IND_DRUM_SMD' || fam === 'IND_CDR_SMD' ||
    fam === 'IND_DRUM_THT' || fam === 'IND_MOLDED' || fam === 'IND_TOROID' ||
    pkg.startsWith('IND-') || pkg.startsWith('TOROID-') || up.startsWith('PK0') || up.startsWith('PK1') || up.startsWith('TOROID_')
  ) {
    return 'inductor';
  }

  return null;
}

/**
 * Renders any of the 15 standardized schematic symbols centered at (0,0)
 * inside a local coordinate space roughly [-halfW..+halfW, -halfH..+halfH].
 * Matches the user's attached Schematic Symbols Key (1..15).
 */
export function renderDiscreteSymbolSvg(
  kind: DiscreteSchematicSymbolKind,
  halfW: number,
  halfH: number,
  strokeCol = '#334155',
  showTerminalLabels = false
): React.ReactNode {
  const s = Math.max(0.75, Math.min(halfW / 32, halfH / 24, 2.2));
  const creamFill = '#f7ebc6';
  const darkFill = '#3f3f46';
  const orangeFill = '#d96b27';
  const lw = Math.max(1.3, 1.45 * s);
  const labelFont = Math.max(7, 8.5 * s);

  switch (kind) {
    case 'resistor': {
      // 1 = RESISTOR (cream box, leads A/B)
      const bw = 28 * s;
      const bh = 11 * s;
      return (
        <g pointerEvents="none">
          <line x1={-halfW} y1={0} x2={-bw / 2} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <line x1={bw / 2} y1={0} x2={halfW} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <rect x={-bw / 2} y={-bh / 2} width={bw} height={bh} fill={creamFill} stroke={strokeCol} strokeWidth={lw} />
          {showTerminalLabels && (
            <>
              <text x={-bw / 2 - 6 * s} y={-6 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">A</text>
              <text x={bw / 2 + 6 * s} y={-6 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">B</text>
            </>
          )}
        </g>
      );
    }

    case 'zener': {
      // 2 = ZENER DIODE (triangle + angled wing cathode bar, leads A/K)
      const tw = 9 * s;
      const th = 10 * s;
      return (
        <g pointerEvents="none">
          <line x1={-halfW} y1={0} x2={-tw} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <line x1={tw} y1={0} x2={halfW} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <polygon points={`${-tw},${-th} ${-tw},${th} ${tw},0`} fill={creamFill} stroke={strokeCol} strokeWidth={lw} strokeLinejoin="round" />
          <polyline
            points={`${tw - 3 * s},${-th - 2 * s} ${tw},${-th} ${tw},${th} ${tw + 3 * s},${th + 2 * s}`}
            fill="none"
            stroke={strokeCol}
            strokeWidth={lw * 1.15}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {showTerminalLabels && (
            <>
              <text x={-tw - 8 * s} y={-5 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">A</text>
              <text x={tw + 8 * s} y={-5 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">K</text>
            </>
          )}
        </g>
      );
    }

    case 'schottky': {
      // 3 = SCHOTTKY DIODE (triangle + hooked/bent cathode bar, leads A/K)
      const tw = 9 * s;
      const th = 10 * s;
      return (
        <g pointerEvents="none">
          <line x1={-halfW} y1={0} x2={-tw} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <line x1={tw} y1={0} x2={halfW} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <polygon points={`${-tw},${-th} ${-tw},${th} ${tw},0`} fill={creamFill} stroke={strokeCol} strokeWidth={lw} strokeLinejoin="round" />
          <path
            d={`M ${tw - 3.5 * s} ${-th + 2 * s} L ${tw - 3.5 * s} ${-th} L ${tw} ${-th} L ${tw} ${th} L ${tw + 3.5 * s} ${th} L ${tw + 3.5 * s} ${th - 2 * s}`}
            fill="none"
            stroke={strokeCol}
            strokeWidth={lw * 1.15}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {showTerminalLabels && (
            <>
              <text x={-tw - 8 * s} y={-5 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">A</text>
              <text x={tw + 8 * s} y={-5 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">K</text>
            </>
          )}
        </g>
      );
    }

    case 'led': {
      // 4 = LED (triangle + bar + 2 outward arrows, leads A/K)
      const tw = 8 * s;
      const th = 9.5 * s;
      return (
        <g pointerEvents="none">
          <line x1={-halfW} y1={0} x2={-tw} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <line x1={tw} y1={0} x2={halfW} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <polygon points={`${-tw},${-th} ${-tw},${th} ${tw},0`} fill={creamFill} stroke={strokeCol} strokeWidth={lw} strokeLinejoin="round" />
          <line x1={tw} y1={-th} x2={tw} y2={th} stroke={strokeCol} strokeWidth={lw * 1.2} />
          <g stroke="#52525b" strokeWidth={lw * 0.9} fill="#52525b" strokeLinecap="round">
            <line x1={-3 * s} y1={-th - 2 * s} x2={3.5 * s} y2={-th - 10 * s} />
            <polygon points={`${3.5 * s},${-th - 10 * s} ${0.2 * s},${-th - 8.2 * s} ${3.2 * s},${-th - 6.2 * s}`} stroke="none" />
            <line x1={3 * s} y1={-th - 1 * s} x2={9.5 * s} y2={-th - 9 * s} />
            <polygon points={`${9.5 * s},${-th - 9 * s} ${6.2 * s},${-th - 7.2 * s} ${9.2 * s},${-th - 5.2 * s}`} stroke="none" />
          </g>
          {showTerminalLabels && (
            <>
              <text x={-tw - 8 * s} y={-5 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">A</text>
              <text x={tw + 8 * s} y={-5 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">K</text>
            </>
          )}
        </g>
      );
    }

    case 'ldr': {
      // 5 = LDR (circle around resistor box, leads A/B)
      const bw = 22 * s;
      const bh = 9 * s;
      const r = 15.5 * s;
      return (
        <g pointerEvents="none">
          <circle cx={0} cy={0} r={r} fill="none" stroke={strokeCol} strokeWidth={lw * 0.95} />
          <line x1={-halfW} y1={0} x2={-bw / 2} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <line x1={bw / 2} y1={0} x2={halfW} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <rect x={-bw / 2} y={-bh / 2} width={bw} height={bh} fill={creamFill} stroke={strokeCol} strokeWidth={lw} />
          {showTerminalLabels && (
            <>
              <text x={-r - 6 * s} y={-5 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">A</text>
              <text x={r + 6 * s} y={-5 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">B</text>
            </>
          )}
        </g>
      );
    }

    case 'capacitor': {
      // 6 = CAPACITOR (two dark vertical parallel plates)
      const ph = 12 * s;
      const gap = 3.5 * s;
      const pw = 3.2 * s;
      return (
        <g pointerEvents="none">
          <line x1={-halfW} y1={0} x2={-gap} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <line x1={gap} y1={0} x2={halfW} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <rect x={-gap - pw} y={-ph} width={pw} height={ph * 2} fill={darkFill} stroke={strokeCol} strokeWidth={0.6 * s} />
          <rect x={gap} y={-ph} width={pw} height={ph * 2} fill={darkFill} stroke={strokeCol} strokeWidth={0.6 * s} />
          {showTerminalLabels && (
            <>
              <text x={-gap - 12 * s} y={-7 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">A</text>
              <text x={gap + 12 * s} y={-7 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">B</text>
            </>
          )}
        </g>
      );
    }

    case 'cap_pol': {
      // 7 = POLARIZED CAPACITOR (+ left, hollow left plate, filled right plate)
      const ph = 12 * s;
      const gap = 3 * s;
      const pw = 5 * s;
      return (
        <g pointerEvents="none">
          <line x1={-halfW} y1={0} x2={-gap - pw} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <line x1={gap + pw} y1={0} x2={halfW} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <rect x={-gap - pw} y={-ph} width={pw} height={ph * 2} fill="#ffffff" stroke={strokeCol} strokeWidth={lw * 0.9} />
          <rect x={gap} y={-ph} width={pw} height={ph * 2} fill={darkFill} stroke={strokeCol} strokeWidth={lw * 0.9} />
          <text x={-gap - pw - 6.5 * s} y={-5.5 * s} fontSize={labelFont * 1.35} fontWeight="bold" fill="#0f172a" textAnchor="middle">+</text>
        </g>
      );
    }

    case 'cap_var': {
      // 8 = VARIABLE CAPACITOR (two dark plates + diagonal arrow, leads A/B)
      const ph = 11.5 * s;
      const gap = 3 * s;
      const pw = 3.2 * s;
      return (
        <g pointerEvents="none">
          <line x1={-halfW} y1={0} x2={-gap} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <line x1={gap} y1={0} x2={halfW} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <rect x={-gap - pw} y={-ph} width={pw} height={ph * 2} fill={darkFill} stroke={strokeCol} strokeWidth={0.6 * s} />
          <rect x={gap} y={-ph} width={pw} height={ph * 2} fill={darkFill} stroke={strokeCol} strokeWidth={0.6 * s} />
          <line x1={-12 * s} y1={13 * s} x2={12 * s} y2={-13 * s} stroke={strokeCol} strokeWidth={lw} strokeLinecap="round" />
          <polygon points={`${13 * s},${-14 * s} ${7 * s},${-11.5 * s} ${10.5 * s},${-8 * s}`} fill={strokeCol} />
          {showTerminalLabels && (
            <>
              <text x={-gap - 12 * s} y={-7 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">A</text>
              <text x={gap + 12 * s} y={-7 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">B</text>
            </>
          )}
        </g>
      );
    }

    case 'res_var': {
      // 9 = VARIABLE RESISTOR (cream box + top wiper arrow C, leads A/B)
      const bw = 28 * s;
      const bh = 10.5 * s;
      return (
        <g pointerEvents="none">
          <line x1={-halfW} y1={2 * s} x2={-bw / 2} y2={2 * s} stroke={strokeCol} strokeWidth={lw} />
          <line x1={bw / 2} y1={2 * s} x2={halfW} y2={2 * s} stroke={strokeCol} strokeWidth={lw} />
          <rect x={-bw / 2} y={2 * s - bh / 2} width={bw} height={bh} fill={creamFill} stroke={strokeCol} strokeWidth={lw} />
          <line x1={0} y1={-halfH} x2={0} y2={2 * s - bh / 2 - 2 * s} stroke={strokeCol} strokeWidth={lw} />
          <polygon points={`0,${2 * s - bh / 2 - 0.5 * s} ${-4 * s},${2 * s - bh / 2 - 6.5 * s} ${4 * s},${2 * s - bh / 2 - 6.5 * s}`} fill={strokeCol} />
          {showTerminalLabels && (
            <>
              <text x={-bw / 2 - 6 * s} y={-4 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">A</text>
              <text x={bw / 2 + 6 * s} y={-4 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">B</text>
              <text x={-6 * s} y={-halfH + 8 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="end">C</text>
            </>
          )}
        </g>
      );
    }

    case 'inductor': {
      // 10 = INDUCTOR (4 smooth humps)
      const r = 5.2 * s;
      const total = r * 8;
      const x0 = -total / 2;
      const d = [0, 1, 2, 3].map(
        i => `${i === 0 ? `M ${x0} ${2 * s}` : ''} A ${r} ${r * 1.15} 0 0 1 ${x0 + (i + 1) * r * 2} ${2 * s}`
      ).join(' ');
      return (
        <g pointerEvents="none">
          <line x1={-halfW} y1={2 * s} x2={x0} y2={2 * s} stroke={strokeCol} strokeWidth={lw} />
          <line x1={x0 + total} y1={2 * s} x2={halfW} y2={2 * s} stroke={strokeCol} strokeWidth={lw} />
          <path d={d} fill="none" stroke={strokeCol} strokeWidth={lw * 1.1} strokeLinecap="round" />
        </g>
      );
    }

    case 'thermistor': {
      // 11 = THERMISTOR (cream box + diagonal slash with flat top hook, leads A/B)
      const bw = 28 * s;
      const bh = 10.5 * s;
      return (
        <g pointerEvents="none">
          <line x1={-halfW} y1={0} x2={-bw / 2} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <line x1={bw / 2} y1={0} x2={halfW} y2={0} stroke={strokeCol} strokeWidth={lw} />
          <rect x={-bw / 2} y={-bh / 2} width={bw} height={bh} fill={creamFill} stroke={strokeCol} strokeWidth={lw} />
          <polyline
            points={`${-10 * s},${10 * s} ${7 * s},${-10 * s} ${15 * s},${-10 * s}`}
            fill="none"
            stroke={strokeCol}
            strokeWidth={lw * 1.05}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {showTerminalLabels && (
            <>
              <text x={-bw / 2 - 6 * s} y={-6 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">A</text>
              <text x={bw / 2 + 6 * s} y={-6 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b" textAnchor="middle">B</text>
            </>
          )}
        </g>
      );
    }

    case 'pnp_bjt':
    case 'npn_bjt': {
      // 12 = PNP, 13 = NPN (dashed circle, orange vertical base bar, C/E leads, inward/outward arrow)
      const r = 17 * s;
      const isPnp = kind === 'pnp_bjt';
      return (
        <g pointerEvents="none">
          <circle cx={2 * s} cy={0} r={r} fill="none" stroke="#64748b" strokeWidth={lw * 0.7} strokeDasharray={`${3 * s} ${2.2 * s}`} />
          {/* Base lead B */}
          <line x1={-halfW} y1={0} x2={-6 * s} y2={0} stroke={strokeCol} strokeWidth={lw} />
          {/* Orange vertical base bar */}
          <rect x={-6 * s} y={-10.5 * s} width={3.6 * s} height={21 * s} fill={orangeFill} stroke={strokeCol} strokeWidth={lw * 0.75} />
          {/* Collector lead C */}
          <polyline points={`${-2.4 * s},${-5 * s} ${9 * s},${-12 * s} ${9 * s},${-halfH}`} fill="none" stroke={strokeCol} strokeWidth={lw} strokeLinejoin="round" />
          {/* Emitter lead E */}
          <polyline points={`${-2.4 * s},${5 * s} ${9 * s},${12 * s} ${9 * s},${halfH}`} fill="none" stroke={strokeCol} strokeWidth={lw} strokeLinejoin="round" />
          {/* Arrow: PNP points inward toward base bar; NPN points outward away from base bar */}
          {isPnp ? (
            <polygon points={`${-2 * s},${5.2 * s} ${4.8 * s},${5.2 * s} ${1.6 * s},${11.2 * s}`} fill="#52525b" />
          ) : (
            <polygon points={`${8.8 * s},${11.9 * s} ${2.0 * s},${11.8 * s} ${5.2 * s},${5.8 * s}`} fill="#52525b" />
          )}
          {showTerminalLabels && (
            <>
              <text x={-halfW + 4 * s} y={-4 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b">B</text>
              <text x={14 * s} y={-halfH + 8 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b">C</text>
              <text x={14 * s} y={halfH - 2 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b">E</text>
            </>
          )}
        </g>
      );
    }

    case 'p_mosfet':
    case 'n_mosfet': {
      // 14 = PNP/P-Ch MOSFET, 15 = NPN/N-Ch MOSFET (G/D/S, split channel, substrate arrow, body diode)
      const isP = kind === 'p_mosfet';
      const chX = -2 * s;
      const gX = -7 * s;
      const dsX = 7 * s;
      const bdX = 14 * s;
      return (
        <g pointerEvents="none">
          {/* Gate lead & bar */}
          <polyline points={`${-halfW},${9 * s} ${gX},${9 * s} ${gX},${-9 * s}`} fill="none" stroke={strokeCol} strokeWidth={lw} />
          {/* 3 split channel segments */}
          <line x1={chX} y1={-11 * s} x2={chX} y2={-5 * s} stroke={strokeCol} strokeWidth={lw * 1.4} />
          <line x1={chX} y1={-2.5 * s} x2={chX} y2={2.5 * s} stroke={strokeCol} strokeWidth={lw * 1.4} />
          <line x1={chX} y1={5 * s} x2={chX} y2={11 * s} stroke={strokeCol} strokeWidth={lw * 1.4} />
          {/* Drain top lead */}
          <polyline points={`${chX},${-8 * s} ${dsX},${-8 * s} ${dsX},${-halfH}`} fill="none" stroke={strokeCol} strokeWidth={lw} />
          {/* Source bottom lead + substrate tie */}
          <polyline points={`${chX},${8 * s} ${dsX},${8 * s} ${dsX},${halfH}`} fill="none" stroke={strokeCol} strokeWidth={lw} />
          <polyline points={`${chX},${0} ${dsX},${0} ${dsX},${8 * s}`} fill="none" stroke={strokeCol} strokeWidth={lw * 0.95} />
          {/* Channel arrow: N-Ch points inward to channel, P-Ch points outward */}
          {isP ? (
            <polygon points={`${dsX - 0.5 * s},${0} ${chX + 2.5 * s},${-3 * s} ${chX + 2.5 * s},${3 * s}`} fill="#1e293b" />
          ) : (
            <polygon points={`${chX + 0.5 * s},${0} ${dsX - 1.5 * s},${-3 * s} ${dsX - 1.5 * s},${3 * s}`} fill="#1e293b" />
          )}
          {/* Parallel Body Diode */}
          <polyline points={`${dsX},${-8 * s} ${bdX},${-8 * s} ${bdX},${8 * s} ${dsX},${8 * s}`} fill="none" stroke={strokeCol} strokeWidth={lw * 0.9} />
          {isP ? (
            <>
              <polygon points={`${bdX - 3.2 * s},${-2.5 * s} ${bdX + 3.2 * s},${-2.5 * s} ${bdX},${3 * s}`} fill="#1e293b" />
              <line x1={bdX - 3.5 * s} y1={3 * s} x2={bdX + 3.5 * s} y2={3 * s} stroke={strokeCol} strokeWidth={lw * 0.95} />
            </>
          ) : (
            <>
              <polygon points={`${bdX - 3.2 * s},${2.5 * s} ${bdX + 3.2 * s},${2.5 * s} ${bdX},${-3 * s}`} fill="#1e293b" />
              <line x1={bdX - 3.5 * s} y1={-3 * s} x2={bdX + 3.5 * s} y2={-3 * s} stroke={strokeCol} strokeWidth={lw * 0.95} />
            </>
          )}
          {showTerminalLabels && (
            <>
              <text x={-halfW + 3 * s} y={5 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b">G</text>
              <text x={dsX + 5 * s} y={-halfH + 8 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b">D</text>
              <text x={dsX + 5 * s} y={halfH - 2 * s} fontSize={labelFont} fontFamily="sans-serif" fill="#1e293b">S</text>
            </>
          )}
        </g>
      );
    }
  }
}

/**
 * Renders custom internal SVG schematic artwork for Optocouplers, Tactile Switches,
 * and all 15 standardized discrete symbols (Resistor, Zener, Schottky, LED, LDR,
 * Capacitor, Polarized Cap, Variable Cap, Variable Resistor, Inductor, Thermistor,
 * PNP/NPN BJT, P-Ch/N-Ch MOSFET).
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
          <g stroke={strokeCol} strokeWidth={1.25} fill="#e0f2fe">
            <polygon points={`${outX - 9},-8 ${outX - 9},8 ${outX + 7},0`} />
            <circle cx={outX + 9.5} cy={0} r={2.2} fill="#fef08a" />
            <polyline points={`${outX - 6},2 ${outX - 4},2 ${outX - 3},-2 ${outX - 1},-2`} fill="none" strokeWidth={0.9} />
            <polyline points={`${outX - 6},2 ${outX - 5},-2 ${outX - 1},-2`} fill="none" strokeWidth={0.9} />
            <line x1={outX + 11.7} y1={0} x2={boxW / 2} y2={0} />
          </g>
        )}

        {isTriac && (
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
    const yTop = -boxH * 0.25;
    const yBot = boxH * 0.25;
    return (
      <g stroke={strokeCol} strokeWidth={1.45} fill="none" pointerEvents="none">
        <line x1={-boxW / 2} y1={yTop} x2={boxW / 2} y2={yTop} />
        <line x1={-boxW / 2} y1={yBot} x2={boxW / 2} y2={yBot} />
        <circle cx={0} cy={yTop} r={1.8} fill={strokeCol} />
        <circle cx={0} cy={yBot} r={1.8} fill={strokeCol} />
        <line x1={-6} y1={yBot - 2} x2={-6} y2={yTop + 2} strokeWidth={1.7} />
        <line x1={-12} y1={0} x2={-6} y2={0} strokeWidth={1.3} />
        <line x1={-12} y1={-5} x2={-12} y2={5} strokeWidth={1.8} />
      </g>
    );
  }

  if (isTact2) {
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

  const discreteKind = resolveDiscreteSymbolKind(name);
  if (discreteKind) {
    return (
      <g pointerEvents="none">
        <rect
          x={-boxW / 2 + 0.5}
          y={-boxH / 2 + 0.5}
          width={Math.max(10, boxW - 1)}
          height={Math.max(10, boxH - 1)}
          fill={isSelected ? '#fff7ed' : '#ffffff'}
          stroke={isSelected ? '#ea580c' : 'none'}
          strokeWidth={isSelected ? 1.5 : 0}
        />
        {renderDiscreteSymbolSvg(discreteKind, boxW / 2, boxH / 2, strokeCol, false)}
      </g>
    );
  }

  return null;
}
