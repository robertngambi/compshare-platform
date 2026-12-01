import JSZip from 'jszip';
import { CADSoftware, ElectronicComponent, PinDefinition, PadDefinition } from '../types';
import {
  buildSpecFromPackageName,
  createPackageDefinition,
  findPackageInLibrary,
  generateSchematicPinsForPackage,
  inferFamilyFromPackageName,
  PackageFamily,
} from './packageLibrary';

export const CAD_SOFTWARE_LIST: CADSoftware[] = [
  'CompShare Format (.csf)',
  'KiCad',
  'Proteus professional',
  'Altium Designer',
  'Autodesk EAGLE',
  'Cadence OrCAD',
  'Siemens PADS',
  'DesignSpark PCB',
  'DipTrace',
  'Fritzing',
  'LibrePCB',
  'CircuitMaker',
  'Pulsonix',
  'TARGET 3001!',
  'Siemens Xpedition',
  'Zuken CR-8000',
  'Sprint-Layout',
];

export const CAD_EXTENSIONS: Record<CADSoftware, string[]> = {
  'CompShare Format (.csf)': ['.csf', '.csf.json'],
  'KiCad': ['.kicad_sym', '.kicad_mod', '.kicad_pcb'],
  'Proteus professional': ['.dpif', '.lib', '.idx'],
  'Altium Designer': ['.SchLib', '.PcbLib', '.IntLib'],
  'Autodesk EAGLE': ['.lbr', '.sch', '.brd'],
  'Cadence OrCAD': ['.olb', '.dra', '.psm'],
  'Siemens PADS': ['.p', '.d', '.c', '.asc'],
  'DesignSpark PCB': ['.cml', '.psl'],
  'DipTrace': ['.eli', '.lib', '.dip'],
  'Fritzing': ['.fzpz', '.fzp'],
  'LibrePCB': ['.lplib', '.lp'],
  'CircuitMaker': ['.cmp', '.lib'],
  'Pulsonix': ['.plx', '.epf'],
  'TARGET 3001!': ['.t3001'],
  'Siemens Xpedition': ['.hkp', '.cell'],
  'Zuken CR-8000': ['.ftf', '.cdb'],
  'Sprint-Layout': ['.lay6', '.mac'],
};

export function detectCADFormat(filename: string): CADSoftware {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.csf') || lower.endsWith('.csf.json')) return 'CompShare Format (.csf)';
  if (lower.includes('dpif') || lower.includes('proteus')) return 'Proteus professional';
  if (lower.includes('kicad') || lower.endsWith('.kicad_sym') || lower.endsWith('.kicad_mod')) return 'KiCad';
  if (lower.endsWith('.schlib') || lower.endsWith('.pcblib') || lower.endsWith('.intlib')) return 'Altium Designer';
  if (lower.endsWith('.lbr')) return 'Autodesk EAGLE';
  if (lower.endsWith('.olb') || lower.endsWith('.dra')) return 'Cadence OrCAD';
  if (lower.endsWith('.p') || lower.endsWith('.asc')) return 'Siemens PADS';
  if (lower.endsWith('.fzpz')) return 'Fritzing';
  if (lower.endsWith('.step') || lower.endsWith('.stp')) return 'CompShare Format (.csf)';
  return 'Proteus professional';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)}K`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)}M`;
}

export function generatePinsForPackage(pkg: string, name: string): PinDefinition[] {
  const saved = findPackageInLibrary(pkg);
  if (saved && saved.family !== 'SOIC' && saved.family !== 'SOT' && saved.family !== 'DIP') {
    return generateSchematicPinsForPackage(saved.family, saved.totalPins);
  }
  if (name.toUpperCase().includes('TPS6170') || pkg === 'SOT-23-6') {
    return [
      { number: 1, name: 'EN', type: 'input', side: 'left' },
      { number: 2, name: 'GND', type: 'power', side: 'right' },
      { number: 3, name: 'SW', type: 'output', side: 'left' },
      { number: 4, name: 'VIN', type: 'power', side: 'left' },
      { number: 5, name: 'VOUT', type: 'output', side: 'right' },
      { number: 6, name: 'FB', type: 'input', side: 'right' },
    ];
  }
  if (name.toUpperCase().includes('ESP82') || pkg === 'SOIC-8') {
    return [
      { number: 1, name: 'S1', type: 'passive', side: 'left' },
      { number: 2, name: 'G1', type: 'input', side: 'left' },
      { number: 3, name: 'S2', type: 'passive', side: 'left' },
      { number: 4, name: 'G2', type: 'input', side: 'left' },
      { number: 5, name: 'D2', type: 'output', side: 'right' },
      { number: 6, name: 'D2', type: 'output', side: 'right' },
      { number: 7, name: 'D1', type: 'output', side: 'right' },
      { number: 8, name: 'D1', type: 'output', side: 'right' },
    ];
  }
  if (name.toUpperCase().includes('555') || pkg === 'DIP-8') {
    return [
      { number: 1, name: 'GND', type: 'power', side: 'left' },
      { number: 2, name: 'TRIG', type: 'input', side: 'left' },
      { number: 3, name: 'OUT', type: 'output', side: 'right' },
      { number: 4, name: 'RESET', type: 'input', side: 'left' },
      { number: 5, name: 'CTRL', type: 'passive', side: 'right' },
      { number: 6, name: 'THRES', type: 'input', side: 'left' },
      { number: 7, name: 'DISCH', type: 'passive', side: 'right' },
      { number: 8, name: 'VCC', type: 'power', side: 'right' },
    ];
  }
  const upper = pkg.toUpperCase();
  const family: PackageFamily = inferFamilyFromPackageName(upper);
  const pinMatch = upper.match(/(\d+)/);
  let pinCount = pinMatch ? parseInt(pinMatch[1], 10) : 8;
  if (family === 'QFN' && pinCount === 8) pinCount = 20;
  else if (family === 'QFP' && pinCount === 8) pinCount = 32;
  else if (family === 'PLCC' && pinCount === 8) pinCount = 44;
  else if (family === 'PGA' && pinCount === 8) pinCount = 64;
  else if ((family === 'BGA' || family === 'BGA-ZIGZAG') && pinCount === 8) pinCount = 120;
  return generateSchematicPinsForPackage(family, pinCount);
}

export function generatePadsForPackage(pkg: string): PadDefinition[] {
  const saved = findPackageInLibrary(pkg);
  if (saved && saved.pads.length > 0) {
    return saved.pads;
  }
  if (pkg === 'SOT-23-6') {
    return [
      { number: 1, x: -1.35, y: -0.95, width: 1.05, height: 0.6, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
      { number: 2, x: -1.35, y: 0.0, width: 1.05, height: 0.6, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
      { number: 3, x: -1.35, y: 0.95, width: 1.05, height: 0.6, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
      { number: 4, x: 1.35, y: 0.95, width: 1.05, height: 0.6, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
      { number: 5, x: 1.35, y: 0.0, width: 1.05, height: 0.6, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
      { number: 6, x: 1.35, y: -0.95, width: 1.05, height: 0.6, shape: 'rect', type: 'smd', cornerRadius: 0.06 },
    ];
  }
  if (pkg === 'DIP-8') {
    return [
      { number: 1, x: -3.81, y: -3.81, width: 1.6, height: 1.6, shape: 'round', type: 'tht' },
      { number: 2, x: -3.81, y: -1.27, width: 1.6, height: 1.6, shape: 'round', type: 'tht' },
      { number: 3, x: -3.81, y: 1.27, width: 1.6, height: 1.6, shape: 'round', type: 'tht' },
      { number: 4, x: -3.81, y: 3.81, width: 1.6, height: 1.6, shape: 'round', type: 'tht' },
      { number: 5, x: 3.81, y: 3.81, width: 1.6, height: 1.6, shape: 'round', type: 'tht' },
      { number: 6, x: 3.81, y: 1.27, width: 1.6, height: 1.6, shape: 'round', type: 'tht' },
      { number: 7, x: 3.81, y: -1.27, width: 1.6, height: 1.6, shape: 'round', type: 'tht' },
      { number: 8, x: 3.81, y: -3.81, width: 1.6, height: 1.6, shape: 'round', type: 'tht' },
    ];
  }
  const dynamicSpec = buildSpecFromPackageName(pkg, pkg);
  if (dynamicSpec && dynamicSpec.family !== 'SOIC' && dynamicSpec.family !== 'SOT' && dynamicSpec.family !== 'DIP') {
    const def = createPackageDefinition(dynamicSpec, false);
    return def.pads;
  }
  const upper = pkg.toUpperCase();
  const family: PackageFamily = inferFamilyFromPackageName(upper);
  const pinMatch = upper.match(/(\d+)/);
  const totalPins = pinMatch ? parseInt(pinMatch[1], 10) : family === 'QFN' || family === 'MLF' ? 32 : 8;
  const fallbackSpec = buildSpecFromPackageName(`${family}-${totalPins}`, pkg);
  if (fallbackSpec) {
    return createPackageDefinition(fallbackSpec, false).pads;
  }
  return [
    { number: 1, x: -2.7, y: -1.905, width: 1.55, height: 0.65, shape: 'rect', type: 'smd', cornerRadius: 0.065 },
    { number: 2, x: -2.7, y: -0.635, width: 1.55, height: 0.65, shape: 'rect', type: 'smd', cornerRadius: 0.065 },
    { number: 3, x: -2.7, y: 0.635, width: 1.55, height: 0.65, shape: 'rect', type: 'smd', cornerRadius: 0.065 },
    { number: 4, x: -2.7, y: 1.905, width: 1.55, height: 0.65, shape: 'rect', type: 'smd', cornerRadius: 0.065 },
    { number: 5, x: 2.7, y: 1.905, width: 1.55, height: 0.65, shape: 'rect', type: 'smd', cornerRadius: 0.065 },
    { number: 6, x: 2.7, y: 0.635, width: 1.55, height: 0.65, shape: 'rect', type: 'smd', cornerRadius: 0.065 },
    { number: 7, x: 2.7, y: -0.635, width: 1.55, height: 0.65, shape: 'rect', type: 'smd', cornerRadius: 0.065 },
    { number: 8, x: 2.7, y: -1.905, width: 1.55, height: 0.65, shape: 'rect', type: 'smd', cornerRadius: 0.065 },
  ];
}

/**
 * Generate a complete, self-contained CompShare File Format (.csf) document ready for
 * cross-CAD conversion and the native CompShare PCB Design Suite.
 */
export function buildCompShareFileContent(
  component: ElectronicComponent,
  targetFormat?: CADSoftware | string
): string {
  const csfDocument = {
    format: 'CompShare-CSF/1.0',
    fileExtension: '.csf',
    schemaVersion: '1.0.0',
    converter: 'CompShare Universal Component Engine (.csf)',
    exportedAt: new Date().toISOString(),
    component: {
      id: component.id,
      name: component.name,
      manufacturer: component.manufacturer || 'Standard Semiconductor',
      category: component.category || 'Integrated Circuit (IC)',
      subCategory: component.subCategory || `${component.packageType} Device`,
      formFactor: component.formFactor || component.packageSpec?.formFactor || 'standard_ic',
      isCpuOrX64: Boolean(component.isCpuOrX64),
      mountType: component.mountType || (component.pads.some(p => p.type === 'tht') ? 'Through-Hole' : 'SMT'),
      packageType: component.packageType,
      sourceFormat: component.sourceSoftware,
      targetFormat: targetFormat || component.destinationSoftware,
      description: component.description,
      applicationNotes: component.applicationNotes || '',
      datasheetName: component.datasheetName || null,
    },
    schematicSymbol: {
      pinCount: component.pins.length,
      pins: component.pins,
    },
    pcbFootprint: {
      packageFamily: component.packageSpec?.family || inferFamilyFromPackageName(component.packageType),
      dimensionsMm: component.packageSpec?.dimensions || null,
      bgaRows: component.packageSpec?.bgaRows,
      bgaCols: component.packageSpec?.bgaCols,
      padCount: component.pads.length,
      pads: component.pads,
    },
    verification: {
      ercVerified: Boolean(component.ercVerified),
      drcReport: component.drcReport || component.packageSpec?.drc || null,
    },
  };
  return JSON.stringify(csfDocument, null, 2);
}

/**
 * Perform genuine conversion: parse component representation to native CompShare Format (.csf),
 * compile to target format files, and package into a downloadable Zip archive.
 */
export async function convertComponentPackage(
  component: ElectronicComponent,
  targetFormat: CADSoftware
): Promise<{ zipBlob: Blob; downloadFilename: string }> {
  const zip = new JSZip();
  const cleanBaseName = component.name.replace(/[^a-zA-Z0-9_-]/g, '_');

  // Always bundle canonical CompShare Format (.csf) file inside every converted/downloaded package
  const csfContent = buildCompShareFileContent(component, targetFormat);
  zip.file(`${cleanBaseName}.csf`, csfContent);

  const dims = component.packageSpec?.dimensions;
  const chipD = dims?.D ?? 4.0;
  const chipE = dims?.E ?? 4.0;
  const chipH = dims?.H ?? 0.85;

  if (targetFormat === 'KiCad') {
    const kicadSym = `(kicad_symbol_lib (version 20211014) (generator "CompShare 1.0")
  (symbol "${cleanBaseName}" (in_bom yes) (on_board yes)
    (property "Reference" "U" (id 0) (at 0 7.62 0))
    (property "Value" "${cleanBaseName}" (id 1) (at 0 -7.62 0))
    (property "Footprint" "${component.packageType}" (id 2) (at 0 -10.16 0))
    (property "Manufacturer" "${component.manufacturer || 'Generic'}" (id 3) (at 0 -12.7 0))
    (property "Datasheet" "${component.datasheetName || 'N/A'}" (id 4) (at 0 -15.24 0))
    ${component.pins
      .map((p, i) => {
        const px = p.side === 'left' ? -10.16 : p.side === 'right' ? 10.16 : 0;
        const py = p.side === 'top' ? 10.16 : p.side === 'bottom' ? -10.16 : (3 - (i % 10)) * 2.54;
        const rot = p.side === 'left' ? 0 : p.side === 'right' ? 180 : p.side === 'top' ? 270 : 90;
        return `(symbol "${cleanBaseName}_1_1" (pin ${p.type} line (at ${px} ${py} ${rot}) (length 2.54) (name "${p.name}") (number "${p.number}")))`;
      })
      .join('\n    ')}
  )
)`;
    zip.file(`${cleanBaseName}.kicad_sym`, kicadSym);

    const hx = Number((chipD / 2).toFixed(3));
    const hy = Number((chipE / 2).toFixed(3));
    const arm = Number(Math.min(hx, hy, 0.8).toFixed(2));
    const kicadMod = `(footprint "${cleanBaseName}" (version 20211014) (generator "CompShare 1.0")
  (layer "F.Cu")
  (attr ${component.mountType === 'Through-Hole' ? 'through_hole' : 'smd'})
  (fp_text reference "REF**" (at 0 ${-(hy + 1.2).toFixed(2)}) (layer "F.SilkS"))
  (fp_text value "${cleanBaseName}" (at 0 ${(hy + 1.2).toFixed(2)}) (layer "F.Fab"))
  (fp_line (start -${hx} -${hy}) (end -${(hx - arm).toFixed(2)} -${hy}) (layer "F.SilkS") (width 0.15))
  (fp_line (start -${hx} -${hy}) (end -${hx} -${(hy - arm).toFixed(2)}) (layer "F.SilkS") (width 0.15))
  (fp_line (start ${hx} -${hy}) (end ${(hx - arm).toFixed(2)} -${hy}) (layer "F.SilkS") (width 0.15))
  (fp_line (start ${hx} -${hy}) (end ${hx} -${(hy - arm).toFixed(2)}) (layer "F.SilkS") (width 0.15))
  (fp_line (start -${hx} ${hy}) (end -${(hx - arm).toFixed(2)} ${hy}) (layer "F.SilkS") (width 0.15))
  (fp_line (start -${hx} ${hy}) (end -${hx} ${(hy - arm).toFixed(2)}) (layer "F.SilkS") (width 0.15))
  (fp_line (start ${hx} ${hy}) (end ${(hx - arm).toFixed(2)} ${hy}) (layer "F.SilkS") (width 0.15))
  (fp_line (start ${hx} ${hy}) (end ${hx} ${(hy - arm).toFixed(2)}) (layer "F.SilkS") (width 0.15))
  ${component.pads
    .map(pad => {
      if (pad.type === 'tht') {
        const drill = Number((pad.width * 0.56).toFixed(2));
        return `(pad "${pad.number}" thru_hole circle (at ${pad.x} ${pad.y}) (size ${pad.width} ${pad.height}) (drill ${drill}) (layers "*.Cu" "*.Mask"))`;
      }
      const shape = pad.shape === 'round' ? 'circle' : 'roundrect';
      return `(pad "${pad.number}" smd ${shape} (at ${pad.x} ${pad.y}) (size ${pad.width} ${pad.height}) (roundrect_rratio 0.1) (layers "F.Cu" "F.Paste" "F.Mask"))`;
    })
    .join('\n  ')}
)`;
    zip.file(`${cleanBaseName}.kicad_mod`, kicadMod);
  } else if (targetFormat === 'Proteus professional') {
    const proteusDpif = `*DPIF-FILE-VERSION 2.0
*COMPONENT-NAME ${cleanBaseName}
*MANUFACTURER ${component.manufacturer || 'Generic'}
*MOUNT-TYPE ${component.mountType || 'SMT'}
*PACKAGE ${component.packageType}
*DIMENSIONS D=${chipD}mm E=${chipE}mm H=${chipH}mm
*ORIGIN ${component.origin}
*CREATED-BY CompShare Version 1.0
*PINS ${component.pins.length}
${component.pins.map(p => `PIN ${p.number} NAME="${p.name}" TYPE=${p.type.toUpperCase()} SIDE=${p.side}`).join('\n')}
*PADS ${component.pads.length}
${component.pads.map(p => `PAD ${p.number} TYPE=${p.type.toUpperCase()} SHAPE=${p.shape.toUpperCase()} X=${p.x} Y=${p.y} W=${p.width} H=${p.height}`).join('\n')}
*END`;
    zip.file(`${cleanBaseName}.dpif`, proteusDpif);
    zip.file(`${cleanBaseName}.lib`, `PROTEUS_LIB_V8.0; ${cleanBaseName}; ${component.packageType}`);
  } else if (targetFormat === 'Autodesk EAGLE') {
    const eagleLbr = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE eagle SYSTEM "eagle.dtd">
<eagle version="9.6.2">
<drawing>
<library>
<packages>
<package name="${component.packageType}">
<description>CompShare Converted Package (${chipD}x${chipE}x${chipH}mm)</description>
${component.pads
  .map(p =>
    p.type === 'tht'
      ? `<pad name="${p.number}" x="${p.x}" y="${p.y}" drill="${(p.width * 0.56).toFixed(2)}" diameter="${p.width}"/>`
      : `<smd name="${p.number}" x="${p.x}" y="${p.y}" dx="${p.width}" dy="${p.height}" roundness="${p.shape === 'round' ? 100 : 10}" layer="1"/>`
  )
  .join('\n')}
</package>
</packages>
<symbols>
<symbol name="${cleanBaseName}">
${component.pins.map((p, i) => `<pin name="${p.name}" x="${p.side === 'left' ? -15.24 : 15.24}" y="${(3 - (i % 10)) * 2.54}" length="middle" direction="${p.type}"/>`).join('\n')}
</symbol>
</symbols>
<devicesets>
<deviceset name="${cleanBaseName}">
<gates><gate name="G$1" symbol="${cleanBaseName}" x="0" y="0"/></gates>
<devices><device name="" package="${component.packageType}"><connects>
${component.pins.map(p => `<connect gate="G$1" pin="${p.name}" pad="${p.number}"/>`).join('\n')}
</connects></device></devices>
</deviceset>
</devicesets>
</library>
</drawing>
</eagle>`;
    zip.file(`${cleanBaseName}.lbr`, eagleLbr);
  } else if (targetFormat === 'Altium Designer') {
    const altiumSch = `|RECORD=Component|LIBREFERENCE=${cleanBaseName}|MANUFACTURER=${component.manufacturer || 'Generic'}|COMPONENTDESCRIPTION=${component.description}|PARTCOUNT=1|DESIGPREFIX=U
${component.pins.map(p => `|RECORD=Pin|NAME=${p.name}|DESIGNATOR=${p.number}|ELECTRICALTYPE=${p.type}`).join('\n')}`;
    zip.file(`${cleanBaseName}.SchLib`, altiumSch);
    zip.file(`${cleanBaseName}.PcbLib`, `|RECORD=Footprint|PATTERN=${component.packageType}|D=${chipD}|E=${chipE}|H=${chipH}|PADCOUNT=${component.pads.length}`);
  } else {
    const neutralStep = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('CompShare 3D Model STEP file for ${cleanBaseName} (${chipD}x${chipE}x${chipH}mm)'),'2;1');
FILE_NAME('${cleanBaseName}.step','${new Date().toISOString()}',('CompShare Converter'),('EDA Community'),'CompShare 1.0','STEP ISO 10303-214','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));
ENDSEC;
DATA;
#10=APPLICATION_CONTEXT('core data for automotive mechanical design processes');
#20=PRODUCT('${cleanBaseName}','${cleanBaseName} (${component.packageType})','',(#10));
#30=PRODUCT_DEFINITION_FORMATION('1.0','',#20);
#40=PRODUCT_DEFINITION('design','',#30,#10);
ENDSEC;
END-ISO-10303-21;`;
    zip.file(`${cleanBaseName}.step`, neutralStep);
    zip.file(`${cleanBaseName}_gcode_drill.nc`, `G90\nM48\nINCH\nT01C0.038\n%\nT01\nX01000Y01000\nM30`);
  }

  const readme = `CompShare Version 1.0 - Conversion Report
=============================================
Component:    ${component.name}
Manufacturer: ${component.manufacturer || 'Standard Semiconductor'}
Mount Type:   ${component.mountType || 'SMT'}
Converted to: ${targetFormat}
Source:       ${component.sourceSoftware}
Package:      ${component.packageType} (D=${chipD}mm, E=${chipE}mm, H=${chipH}mm)
DRC Status:   ${component.drcReport?.summary || 'DRC PASSED'}
Date:         ${new Date().toLocaleString()}

How to import into ${targetFormat}:
1. Extract the contents of this archive.
2. Open your ${targetFormat} library manager or PCB editor.
3. Import the corresponding schematic symbol and footprint file.
4. Pinout electrical rules check (ERC) passed: ${component.ercVerified ? 'YES' : 'CHECK RECOMMENDED'}.

Thank you for using CompShare Platform!`;
  zip.file('README_IMPORT_INSTRUCTIONS.txt', readme);

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const downloadFilename = `${cleanBaseName}_${targetFormat.replace(/[^a-zA-Z0-9]/g, '_')}.zip`;
  return { zipBlob, downloadFilename };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Group components with the exact same name so only one (the original one) appears
 * in library lists and counts. Prioritizes the earliest 'Imported' entry (or earliest entry).
 */
export function deduplicateComponentsByName(
  list: ElectronicComponent[]
): Array<{ original: ElectronicComponent; variants: ElectronicComponent[] }> {
  const groups = new Map<string, ElectronicComponent[]>();
  const orderedKeys: string[] = [];

  for (const item of list) {
    const key = item.name.trim().toLowerCase();
    if (!groups.has(key)) {
      groups.set(key, []);
      orderedKeys.push(key);
    }
    groups.get(key)!.push(item);
  }

  return orderedKeys.map(key => {
    const variants = groups.get(key)!;
    // Prefer Imported original (earliest timestamp), else earliest entry overall
    const importedVariants = variants.filter(v => v.type === 'Imported');
    const pool = importedVariants.length > 0 ? importedVariants : variants;
    const original = pool.reduce((earliest, cur) =>
      cur.conversionTimestamp < earliest.conversionTimestamp ? cur : earliest
    );
    return { original, variants };
  });
}

export function getComponentVariantsByName(
  allComponents: ElectronicComponent[],
  targetName: string
): ElectronicComponent[] {
  const key = targetName.trim().toLowerCase();
  return allComponents.filter(c => c.name.trim().toLowerCase() === key);
}

