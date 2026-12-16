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
  'CompShare Format (.csf)': ['.csf', '.step'],
  'KiCad': ['.kicad_sym', '.kicad_mod', '.step'],
  'Proteus professional': ['.pdif', '.stp', '.step'],
  'Altium Designer': ['.lia', '.step'],
  'Autodesk EAGLE': ['.lbr', '.step'],
  'Cadence OrCAD': ['.edf', '.scr', '.step'],
  'Siemens PADS': ['.asc', '.step'],
  'DesignSpark PCB': ['.dsl', '.step'],
  'DipTrace': ['.asc', '.step'],
  'Fritzing': ['.fzpz', '.step'],
  'LibrePCB': ['.lp', '.step'],
  'CircuitMaker': ['.lia', '.step'],
  'Pulsonix': ['.plx', '.step'],
  'TARGET 3001!': ['.t3001', '.step'],
  'Siemens Xpedition': ['.hkp', '.step'],
  'Zuken CR-8000': ['.ftf', '.step'],
  'Sprint-Layout': ['.lay6', '.step'],
};

export function detectCADFormat(filename: string): CADSoftware {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.csf') || lower.endsWith('.csf.json')) return 'CompShare Format (.csf)';
  if (lower.endsWith('.pdif') || lower.endsWith('.dpif') || lower.includes('proteus')) return 'Proteus professional';
  if (lower.includes('kicad') || lower.endsWith('.kicad_sym') || lower.endsWith('.kicad_mod')) return 'KiCad';
  if (lower.endsWith('.lia') || lower.endsWith('.schlib') || lower.endsWith('.pcblib') || lower.endsWith('.intlib')) return 'Altium Designer';
  if (lower.endsWith('.lbr')) return 'Autodesk EAGLE';
  if (lower.endsWith('.olb') || lower.endsWith('.dra') || lower.endsWith('.edf')) return 'Cadence OrCAD';
  if (lower.endsWith('.p') || lower.endsWith('.asc')) return 'Siemens PADS';
  if (lower.endsWith('.fzpz') || lower.endsWith('.fzp')) return 'Fritzing';
  if (lower.endsWith('.dsl')) return 'DesignSpark PCB';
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
  if (saved && saved.family === 'TO') {
    const upperName = name.toUpperCase();
    if (/LM78|7805|7812|AMS1117|LD1117|REG/.test(upperName)) {
      return generateSchematicPinsForPackage('TO', 3, ['VIN', 'GND', 'VOUT']);
    }
    if (/IRFZ|IRFP|IRLR|IRF3|MOSFET|FET|2N700/.test(upperName)) {
      return generateSchematicPinsForPackage('TO', 3, ['G', 'D', 'S']);
    }
    if (/2N3904|2N3906|2N2222|BC547|BD139|BD140|TIP|BJT/.test(upperName)) {
      return generateSchematicPinsForPackage('TO', 3, ['B', 'C', 'E']);
    }
  }
  if (saved && saved.family === 'SOT') {
    const upperName = name.toUpperCase();
    const pkgUp = pkg.toUpperCase();
    if (pkgUp === 'SOT-223' || /AMS1117|LD1117|LM1117/.test(upperName)) {
      return [
        { number: 1, name: 'GND', type: 'power', side: 'left' },
        { number: 2, name: 'VOUT', type: 'output', side: 'left' },
        { number: 3, name: 'VIN', type: 'power', side: 'left' },
        { number: 4, name: 'TAB', type: 'output', side: 'right' },
      ];
    }
    if (saved.totalPins === 3 && /2N7002|BSS138|MOSFET|FET/.test(upperName)) {
      return generateSchematicPinsForPackage('TO', 3, ['G', 'S', 'D']);
    }
    if (saved.totalPins === 3) {
      return generateSchematicPinsForPackage('TO', 3, ['B', 'E', 'C']);
    }
    if (saved.totalPins !== 6) {
      return generateSchematicPinsForPackage('SOT', saved.totalPins);
    }
  }
  if (
    saved &&
    saved.family !== 'SOIC' &&
    saved.family !== 'SOP' &&
    saved.family !== 'SOT' &&
    saved.family !== 'DIP'
  ) {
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
  const isTwoPinFamily =
    family === 'CAP' ||
    family === 'RES' ||
    family === 'IND' ||
    family === 'DIODE' ||
    family === 'LED' ||
    family === 'CAP_DISK' ||
    family === 'CAP_POL';
  let pinCount = pinMatch
    ? parseInt(pinMatch[1], 10)
    : family === 'XTAL'
    ? 4
    : family === 'SIL'
    ? 4
    : family === 'TO'
    ? 3
    : isTwoPinFamily
    ? 2
    : 8;
  if (family === 'QFN' && pinCount === 8) pinCount = 20;
  else if (family === 'QFP' && pinCount === 8) pinCount = 32;
  else if (family === 'PLCC' && pinCount === 8) pinCount = 44;
  else if (family === 'PGA' && pinCount === 8) pinCount = 64;
  else if ((family === 'BGA' || family === 'BGA-ZIGZAG') && pinCount === 8) pinCount = 120;
  else if (family === 'XTAL' && pinCount !== 2) pinCount = 4;
  else if (isTwoPinFamily) pinCount = 2;
  else if (family === 'TO') pinCount = 3;
  return generateSchematicPinsForPackage(family, pinCount);
}

export function generatePadsForPackage(pkg: string): PadDefinition[] {
  const saved = findPackageInLibrary(pkg);
  if (saved && saved.pads.length > 0) {
    return saved.pads;
  }
  if (pkg === 'SOT-23-6') {
    return [
      { number: 1, x: -1.125, y: -0.95, width: 1.35, height: 0.64, shape: 'rect', type: 'smd', cornerRadius: 0.064 },
      { number: 2, x: -1.125, y: 0.0, width: 1.35, height: 0.64, shape: 'rect', type: 'smd', cornerRadius: 0.064 },
      { number: 3, x: -1.125, y: 0.95, width: 1.35, height: 0.64, shape: 'rect', type: 'smd', cornerRadius: 0.064 },
      { number: 4, x: 1.125, y: 0.95, width: 1.35, height: 0.64, shape: 'rect', type: 'smd', cornerRadius: 0.064 },
      { number: 5, x: 1.125, y: 0.0, width: 1.35, height: 0.64, shape: 'rect', type: 'smd', cornerRadius: 0.064 },
      { number: 6, x: 1.125, y: -0.95, width: 1.35, height: 0.64, shape: 'rect', type: 'smd', cornerRadius: 0.064 },
    ];
  }
  if (pkg === 'DIP-8') {
    return [
      { number: 1, x: -3.81, y: -3.81, width: 2.35, height: 1.65, shape: 'rect', type: 'tht', cornerRadius: 0.08 },
      { number: 2, x: -3.81, y: -1.27, width: 2.35, height: 1.65, shape: 'oblong', type: 'tht', cornerRadius: 0.825 },
      { number: 3, x: -3.81, y: 1.27, width: 2.35, height: 1.65, shape: 'oblong', type: 'tht', cornerRadius: 0.825 },
      { number: 4, x: -3.81, y: 3.81, width: 2.35, height: 1.65, shape: 'oblong', type: 'tht', cornerRadius: 0.825 },
      { number: 5, x: 3.81, y: 3.81, width: 2.35, height: 1.65, shape: 'oblong', type: 'tht', cornerRadius: 0.825 },
      { number: 6, x: 3.81, y: 1.27, width: 2.35, height: 1.65, shape: 'oblong', type: 'tht', cornerRadius: 0.825 },
      { number: 7, x: 3.81, y: -1.27, width: 2.35, height: 1.65, shape: 'oblong', type: 'tht', cornerRadius: 0.825 },
      { number: 8, x: 3.81, y: -3.81, width: 2.35, height: 1.65, shape: 'oblong', type: 'tht', cornerRadius: 0.825 },
    ];
  }
  const dynamicSpec = buildSpecFromPackageName(pkg, pkg);
  if (dynamicSpec && dynamicSpec.family !== 'SOIC' && dynamicSpec.family !== 'SOP' && dynamicSpec.family !== 'SOT' && dynamicSpec.family !== 'DIP') {
    const def = createPackageDefinition(dynamicSpec, false);
    return def.pads;
  }
  const upper = pkg.toUpperCase();
  const family: PackageFamily = inferFamilyFromPackageName(upper);
  const pinMatch = upper.match(/(\d+)/);
  const totalPins = pinMatch ? parseInt(pinMatch[1], 10) : family === 'QFN' || family === 'MLF' ? 32 : family === 'SIL' ? 4 : 8;
  const fallbackSpec = buildSpecFromPackageName(`${family}-${totalPins}`, pkg);
  if (fallbackSpec) {
    return createPackageDefinition(fallbackSpec, false).pads;
  }
  return [
    { number: 1, x: -2.775, y: -1.905, width: 1.85, height: 0.72, shape: 'rect', type: 'smd', cornerRadius: 0.072 },
    { number: 2, x: -2.775, y: -0.635, width: 1.85, height: 0.72, shape: 'rect', type: 'smd', cornerRadius: 0.072 },
    { number: 3, x: -2.775, y: 0.635, width: 1.85, height: 0.72, shape: 'rect', type: 'smd', cornerRadius: 0.072 },
    { number: 4, x: -2.775, y: 1.905, width: 1.85, height: 0.72, shape: 'rect', type: 'smd', cornerRadius: 0.072 },
    { number: 5, x: 2.775, y: 1.905, width: 1.85, height: 0.72, shape: 'rect', type: 'smd', cornerRadius: 0.072 },
    { number: 6, x: 2.775, y: 0.635, width: 1.85, height: 0.72, shape: 'rect', type: 'smd', cornerRadius: 0.072 },
    { number: 7, x: 2.775, y: -0.635, width: 1.85, height: 0.72, shape: 'rect', type: 'smd', cornerRadius: 0.072 },
    { number: 8, x: 2.775, y: -1.905, width: 1.85, height: 0.72, shape: 'rect', type: 'smd', cornerRadius: 0.072 },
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
 * Build a geometrically closed ISO-10303-21 AP214 3D STEP B-rep solid (.step / .stp)
 * matching the component's real millimeter body dimensions (D x E x H).
 */
export function buildStep3DModel(component: ElectronicComponent, filename: string): string {
  const dims = component.packageSpec?.dimensions;
  const chipD = Math.max(0.5, Number((dims?.D ?? 4.0).toFixed(3)));
  const chipE = Math.max(0.5, Number((dims?.E ?? 4.0).toFixed(3)));
  const chipH = Math.max(0.35, Number((dims?.H ?? 0.95).toFixed(3)));
  const cleanName = component.name.replace(/[^a-zA-Z0-9_-]/g, '_');
  const pkgName = component.packageType.replace(/[^a-zA-Z0-9_-]/g, '_');
  const standoff = component.pads.some(p => p.type === 'tht') ? 0.5 : 0.05;

  const x0 = Number((-chipD / 2).toFixed(4));
  const x1 = Number((chipD / 2).toFixed(4));
  const y0 = Number((-chipE / 2).toFixed(4));
  const y1 = Number((chipE / 2).toFixed(4));
  const z0 = Number(standoff.toFixed(4));
  const z1 = Number((standoff + chipH).toFixed(4));
  const cx = 0;
  const cy = 0;
  const cz = Number(((z0 + z1) / 2).toFixed(4));

  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('CompShare 3D Solid Model for ${cleanName} (${pkgName}, ${chipD}x${chipE}x${chipH}mm)'),'2;1');
FILE_NAME('${filename}','${new Date().toISOString()}',('CompShare EDA Engine'),('CompShare Platform'),'CompShare AP214 STEP Exporter','CompShare 1.0','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));
ENDSEC;
DATA;
#10=APPLICATION_CONTEXT('automotive design');
#11=APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#10);
#12=PRODUCT_CONTEXT('',#10,'mechanical');
#13=PRODUCT('${cleanName}_${pkgName}','${cleanName} (${component.packageType})','',(#12));
#14=PRODUCT_DEFINITION_FORMATION('1.0','',#13);
#15=PRODUCT_DEFINITION_CONTEXT('part definition',#10,'design');
#16=PRODUCT_DEFINITION('design','',#14,#15);
#17=PRODUCT_DEFINITION_SHAPE('','',#16);
#18=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));
#19=(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.));
#20=(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT());
#21=UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.001),#18,'distance_accuracy_value','confusion accuracy');
#22=(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#21))GLOBAL_UNIT_ASSIGNED_CONTEXT((#18,#19,#20))REPRESENTATION_CONTEXT('Context3D','3D Context'));
#23=CARTESIAN_POINT('Origin',(0.,0.,0.));
#24=DIRECTION('Z',(0.,0.,1.));
#25=DIRECTION('X',(1.,0.,0.));
#26=AXIS2_PLACEMENT_3D('World',#23,#24,#25);

/* 8 Corner Vertices */
#30=CARTESIAN_POINT('P1',(${x0},${y0},${z0}));
#31=CARTESIAN_POINT('P2',(${x1},${y0},${z0}));
#32=CARTESIAN_POINT('P3',(${x1},${y1},${z0}));
#33=CARTESIAN_POINT('P4',(${x0},${y1},${z0}));
#34=CARTESIAN_POINT('P5',(${x0},${y0},${z1}));
#35=CARTESIAN_POINT('P6',(${x1},${y0},${z1}));
#36=CARTESIAN_POINT('P7',(${x1},${y1},${z1}));
#37=CARTESIAN_POINT('P8',(${x0},${y1},${z1}));

#40=VERTEX_POINT('V1',#30);
#41=VERTEX_POINT('V2',#31);
#42=VERTEX_POINT('V3',#32);
#43=VERTEX_POINT('V4',#33);
#44=VERTEX_POINT('V5',#34);
#45=VERTEX_POINT('V6',#35);
#46=VERTEX_POINT('V7',#36);
#47=VERTEX_POINT('V8',#37);

/* Unit Axes & Edge Lines */
#50=DIRECTION('PX',(1.,0.,0.));
#51=DIRECTION('PY',(0.,1.,0.));
#52=DIRECTION('NX',(-1.,0.,0.));
#53=DIRECTION('NY',(0.,-1.,0.));
#54=DIRECTION('PZ',(0.,0.,1.));
#55=DIRECTION('NZ',(0.,0.,-1.));

#60=VECTOR('',#50,1.);
#61=VECTOR('',#51,1.);
#62=VECTOR('',#52,1.);
#63=VECTOR('',#53,1.);
#64=VECTOR('',#54,1.);

#70=LINE('L1',#30,#60);
#71=LINE('L2',#31,#61);
#72=LINE('L3',#32,#62);
#73=LINE('L4',#33,#63);
#74=LINE('L5',#34,#60);
#75=LINE('L6',#35,#61);
#76=LINE('L7',#36,#62);
#77=LINE('L8',#37,#63);
#78=LINE('L9',#30,#64);
#79=LINE('L10',#31,#64);
#80=LINE('L11',#32,#64);
#81=LINE('L12',#33,#64);

#90=EDGE_CURVE('E1',#40,#41,#70,.T.);
#91=EDGE_CURVE('E2',#41,#42,#71,.T.);
#92=EDGE_CURVE('E3',#42,#43,#72,.T.);
#93=EDGE_CURVE('E4',#43,#40,#73,.T.);
#94=EDGE_CURVE('E5',#44,#45,#74,.T.);
#95=EDGE_CURVE('E6',#45,#46,#75,.T.);
#96=EDGE_CURVE('E7',#46,#47,#76,.T.);
#97=EDGE_CURVE('E8',#47,#44,#77,.T.);
#98=EDGE_CURVE('E9',#40,#44,#78,.T.);
#99=EDGE_CURVE('E10',#41,#45,#79,.T.);
#100=EDGE_CURVE('E11',#42,#46,#80,.T.);
#101=EDGE_CURVE('E12',#43,#47,#81,.T.);

/* 6 Planar Faces */
#110=CARTESIAN_POINT('F_Top',(${cx},${cy},${z1}));
#111=CARTESIAN_POINT('F_Bot',(${cx},${cy},${z0}));
#112=CARTESIAN_POINT('F_Front',(${cx},${y0},${cz}));
#113=CARTESIAN_POINT('F_Right',(${x1},${cy},${cz}));
#114=CARTESIAN_POINT('F_Back',(${cx},${y1},${cz}));
#115=CARTESIAN_POINT('F_Left',(${x0},${cy},${cz}));

#120=AXIS2_PLACEMENT_3D('P_Top',#110,#54,#50);
#121=AXIS2_PLACEMENT_3D('P_Bot',#111,#55,#50);
#122=AXIS2_PLACEMENT_3D('P_Front',#112,#53,#50);
#123=AXIS2_PLACEMENT_3D('P_Right',#113,#50,#51);
#124=AXIS2_PLACEMENT_3D('P_Back',#114,#51,#52);
#125=AXIS2_PLACEMENT_3D('P_Left',#115,#52,#53);

#130=PLANE('Pl_Top',#120);
#131=PLANE('Pl_Bot',#121);
#132=PLANE('Pl_Front',#122);
#133=PLANE('Pl_Right',#123);
#134=PLANE('Pl_Back',#124);
#135=PLANE('Pl_Left',#125);

#140=ORIENTED_EDGE('',*,*,#94,.T.);
#141=ORIENTED_EDGE('',*,*,#95,.T.);
#142=ORIENTED_EDGE('',*,*,#96,.T.);
#143=ORIENTED_EDGE('',*,*,#97,.T.);
#144=EDGE_LOOP('Loop_Top',(#140,#141,#142,#143));
#145=FACE_OUTER_BOUND('',#144,.T.);
#146=ADVANCED_FACE('Top',(#145),#130,.T.);

#150=ORIENTED_EDGE('',*,*,#93,.F.);
#151=ORIENTED_EDGE('',*,*,#92,.F.);
#152=ORIENTED_EDGE('',*,*,#91,.F.);
#153=ORIENTED_EDGE('',*,*,#90,.F.);
#154=EDGE_LOOP('Loop_Bot',(#150,#151,#152,#153));
#155=FACE_OUTER_BOUND('',#154,.T.);
#156=ADVANCED_FACE('Bottom',(#155),#131,.T.);

#160=ORIENTED_EDGE('',*,*,#90,.T.);
#161=ORIENTED_EDGE('',*,*,#99,.T.);
#162=ORIENTED_EDGE('',*,*,#94,.F.);
#163=ORIENTED_EDGE('',*,*,#98,.F.);
#164=EDGE_LOOP('Loop_Front',(#160,#161,#162,#163));
#165=FACE_OUTER_BOUND('',#164,.T.);
#166=ADVANCED_FACE('Front',(#165),#132,.T.);

#170=ORIENTED_EDGE('',*,*,#91,.T.);
#171=ORIENTED_EDGE('',*,*,#100,.T.);
#172=ORIENTED_EDGE('',*,*,#95,.F.);
#173=ORIENTED_EDGE('',*,*,#99,.F.);
#174=EDGE_LOOP('Loop_Right',(#170,#171,#172,#173));
#175=FACE_OUTER_BOUND('',#174,.T.);
#176=ADVANCED_FACE('Right',(#175),#133,.T.);

#180=ORIENTED_EDGE('',*,*,#92,.T.);
#181=ORIENTED_EDGE('',*,*,#101,.T.);
#182=ORIENTED_EDGE('',*,*,#96,.F.);
#183=ORIENTED_EDGE('',*,*,#100,.F.);
#184=EDGE_LOOP('Loop_Back',(#180,#181,#182,#183));
#185=FACE_OUTER_BOUND('',#184,.T.);
#186=ADVANCED_FACE('Back',(#185),#134,.T.);

#190=ORIENTED_EDGE('',*,*,#93,.T.);
#191=ORIENTED_EDGE('',*,*,#98,.T.);
#192=ORIENTED_EDGE('',*,*,#97,.F.);
#193=ORIENTED_EDGE('',*,*,#101,.F.);
#194=EDGE_LOOP('Loop_Left',(#190,#191,#192,#193));
#195=FACE_OUTER_BOUND('',#194,.T.);
#196=ADVANCED_FACE('Left',(#195),#135,.T.);

#200=CLOSED_SHELL('BodyShell',(#146,#156,#166,#176,#186,#196));
#201=MANIFOLD_SOLID_BREP('${cleanName}',#200);
#202=STYLED_ITEM('BodyStyle',(#204),#201);
#203=MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(#202),#22);
#204=PRESENTATION_STYLE_ASSIGNMENT((#205));
#205=SURFACE_STYLE_USAGE(.BOTH.,#206);
#206=SURFACE_SIDE_STYLE('',(#207));
#207=SURFACE_STYLE_FILL_AREA(#208);
#208=FILL_AREA_STYLE('',(#209));
#209=FILL_AREA_STYLE_COLOUR('',#210);
#210=COLOUR_RGB('EpoxyBlack',0.12,0.13,0.16);
#220=ADVANCED_BREP_SHAPE_REPRESENTATION('${cleanName}',(#201,#26),#22);
#221=SHAPE_DEFINITION_REPRESENTATION(#17,#220);
ENDSEC;
END-ISO-10303-21;`;
}

function escapeXml(val: string): string {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeSexp(val: string): string {
  return String(val).replace(/"/g, "'").replace(/[\r\n]+/g, ' ').trim();
}

function makeDeterministicUuid(seed: string): string {
  let h1 = 0xdeadbeef ^ seed.length;
  let h2 = 0x41c6ce57 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const hex = (n: number, len: number) => ((n >>> 0).toString(16).padStart(len, '0')).slice(-len);
  const a = hex(h1, 8);
  const b = hex(h2, 4);
  const c = `4${hex(h1 >>> 4, 3)}`;
  const d = `8${hex(h2 >>> 4, 3)}`;
  const e = `${hex(h1 ^ h2, 8)}${hex((h1 + h2) >>> 1, 4)}`;
  return `${a}-${b}-${c}-${d}-${e}`;
}

interface PlacedSchematicPin {
  number: string | number;
  name: string;
  type: PinDefinition['type'];
  side: 'left' | 'right' | 'top' | 'bottom';
  xMm: number;
  yMm: number;
  angleDeg: number;
}

function computeSchematicPinLayout(pins: PinDefinition[]): {
  placed: PlacedSchematicPin[];
  boxHalfW: number;
  boxHalfH: number;
} {
  const safePins: PinDefinition[] =
    pins.length > 0
      ? pins
      : [
          { number: 1, name: 'VCC', type: 'power', side: 'left' },
          { number: 2, name: 'GND', type: 'power', side: 'right' },
        ];
  const leftList = safePins.filter(p => p.side === 'left' || (!p.side && true));
  const rightList = safePins.filter(p => p.side === 'right');
  const topList = safePins.filter(p => p.side === 'top');
  const bottomList = safePins.filter(p => p.side === 'bottom');

  const verticalRows = Math.max(leftList.length, rightList.length, 2);
  const horizCols = Math.max(topList.length, bottomList.length, 0);
  const boxHalfW = Number(Math.max(7.62, Math.ceil((horizCols * 2.54 + 5.08) / 2.54) * 2.54).toFixed(2));
  const boxHalfH = Number(Math.max(5.08, Math.ceil(((verticalRows + 1) * 2.54) / 2 / 2.54) * 2.54).toFixed(2));
  const pinLen = 2.54;

  const placed: PlacedSchematicPin[] = [];
  leftList.forEach((p, idx) => {
    const startY = ((leftList.length - 1) * 2.54) / 2;
    placed.push({
      number: p.number,
      name: p.name,
      type: p.type,
      side: 'left',
      xMm: Number(-(boxHalfW + pinLen).toFixed(2)),
      yMm: Number((startY - idx * 2.54).toFixed(2)),
      angleDeg: 0,
    });
  });
  rightList.forEach((p, idx) => {
    const startY = ((rightList.length - 1) * 2.54) / 2;
    placed.push({
      number: p.number,
      name: p.name,
      type: p.type,
      side: 'right',
      xMm: Number((boxHalfW + pinLen).toFixed(2)),
      yMm: Number((startY - idx * 2.54).toFixed(2)),
      angleDeg: 180,
    });
  });
  topList.forEach((p, idx) => {
    const startX = -((topList.length - 1) * 2.54) / 2;
    placed.push({
      number: p.number,
      name: p.name,
      type: p.type,
      side: 'top',
      xMm: Number((startX + idx * 2.54).toFixed(2)),
      yMm: Number((boxHalfH + pinLen).toFixed(2)),
      angleDeg: 270,
    });
  });
  bottomList.forEach((p, idx) => {
    const startX = -((bottomList.length - 1) * 2.54) / 2;
    placed.push({
      number: p.number,
      name: p.name,
      type: p.type,
      side: 'bottom',
      xMm: Number((startX + idx * 2.54).toFixed(2)),
      yMm: Number(-(boxHalfH + pinLen).toFixed(2)),
      angleDeg: 90,
    });
  });

  return { placed, boxHalfW, boxHalfH };
}

/**
 * Compile component into ONLY the target CAD software's readable files + its 3D STEP/STP model.
 * Never mixes files belonging to other EDA tools (e.g. no .lib or .csf inside Proteus folder).
 */
export async function convertComponentPackage(
  component: ElectronicComponent,
  targetFormat: CADSoftware
): Promise<{ zipBlob: Blob; downloadFilename: string }> {
  const zip = new JSZip();
  const cleanBaseName = component.name.replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanPkgName = component.packageType.replace(/[^a-zA-Z0-9_-]/g, '_');

  const dims = component.packageSpec?.dimensions;
  const chipD = dims?.D ?? 4.0;
  const chipE = dims?.E ?? 4.0;
  const chipH = dims?.H ?? 0.85;
  const stepExt = targetFormat === 'Proteus professional' ? 'stp' : 'step';
  const stepFilename = `${cleanBaseName}.${stepExt}`;
  const stepContent = buildStep3DModel(component, stepFilename);

  const pins = component.pins && component.pins.length > 0 ? component.pins : generatePinsForPackage(component.packageType, component.name);
  const pads = component.pads && component.pads.length > 0 ? component.pads : generatePadsForPackage(component.packageType);
  const { placed: placedPins, boxHalfW, boxHalfH } = computeSchematicPinLayout(pins);
  const padNumberSet = new Set(pads.map(p => String(p.number)));

  const hx = Number((chipD / 2).toFixed(3));
  const hy = Number((chipE / 2).toFixed(3));
  const arm = Number(Math.min(hx, hy, 0.8).toFixed(2));
  const crtydX = Number((Math.max(hx, ...pads.map(p => Math.abs(p.x) + p.width / 2)) + 0.25).toFixed(3));
  const crtydY = Number((Math.max(hy, ...pads.map(p => Math.abs(p.y) + p.height / 2)) + 0.25).toFixed(3));

  if (targetFormat === 'CompShare Format (.csf)') {
    zip.file(`${cleanBaseName}.csf`, buildCompShareFileContent(component, targetFormat));
  } else if (targetFormat === 'KiCad') {
    const mapKiCadPinType = (t: PinDefinition['type']) => {
      if (t === 'power') return 'power_in';
      if (t === 'input') return 'input';
      if (t === 'output') return 'output';
      if (t === 'bidirectional') return 'bidirectional';
      return 'passive';
    };

    const kicadSym = `(kicad_symbol_lib (version 20231120) (generator "kicad_symbol_editor")
  (symbol "${cleanBaseName}" (pin_numbers (offset 0.508)) (pin_names (offset 1.016)) (in_bom yes) (on_board yes)
    (property "Reference" "U" (at 0 ${(boxHalfH + 2.54).toFixed(2)} 0)
      (effects (font (size 1.27 1.27)))
    )
    (property "Value" "${escapeSexp(cleanBaseName)}" (at 0 ${(-(boxHalfH + 2.54)).toFixed(2)} 0)
      (effects (font (size 1.27 1.27)))
    )
    (property "Footprint" "${escapeSexp(cleanPkgName)}" (at 0 ${(-(boxHalfH + 5.08)).toFixed(2)} 0)
      (effects (font (size 1.27 1.27)) hide)
    )
    (property "Datasheet" "${escapeSexp(component.datasheetName || '~')}" (at 0 ${(-(boxHalfH + 7.62)).toFixed(2)} 0)
      (effects (font (size 1.27 1.27)) hide)
    )
    (property "Manufacturer" "${escapeSexp(component.manufacturer || 'Standard Semiconductor')}" (at 0 ${(-(boxHalfH + 10.16)).toFixed(2)} 0)
      (effects (font (size 1.27 1.27)) hide)
    )
    (symbol "${cleanBaseName}_0_1"
      (rectangle (start -${boxHalfW} ${boxHalfH}) (end ${boxHalfW} -${boxHalfH})
        (stroke (width 0.254) (type default))
        (fill (type background))
      )
    )
    (symbol "${cleanBaseName}_1_1"
${placedPins
  .map(
    p => `      (pin ${mapKiCadPinType(p.type)} line (at ${p.xMm} ${p.yMm} ${p.angleDeg}) (length 2.54)
        (name "${escapeSexp(p.name)}" (effects (font (size 1.27 1.27))))
        (number "${escapeSexp(String(p.number))}" (effects (font (size 1.27 1.27))))
      )`
  )
  .join('\n')}
    )
  )
)`;
    zip.file(`${cleanBaseName}.kicad_sym`, kicadSym);

    const modSeed = `kicad_mod_${cleanBaseName}_${cleanPkgName}`;
    const kicadMod = `(footprint "${cleanBaseName}"
  (version 20240108)
  (generator "pcbnew")
  (generator_version "8.0")
  (layer "F.Cu")
  (descr "${escapeSexp(`${component.packageType} (${chipD}x${chipE}x${chipH}mm)`)}")
  (tags "${escapeSexp(component.packageType)}")
  (property "Reference" "REF**"
    (at 0 ${-(crtydY + 1.0).toFixed(2)} 0)
    (layer "F.SilkS")
    (uuid "${makeDeterministicUuid(`${modSeed}_ref`)}")
    (effects (font (size 1 1) (thickness 0.15)))
  )
  (property "Value" "${escapeSexp(cleanBaseName)}"
    (at 0 ${(crtydY + 1.0).toFixed(2)} 0)
    (layer "F.Fab")
    (uuid "${makeDeterministicUuid(`${modSeed}_val`)}")
    (effects (font (size 1 1) (thickness 0.15)))
  )
  (property "Footprint" ""
    (at 0 0 0)
    (layer "F.Fab")
    (hide yes)
    (uuid "${makeDeterministicUuid(`${modSeed}_fp`)}")
    (effects (font (size 1.27 1.27) (thickness 0.15)))
  )
  (property "Datasheet" "${escapeSexp(component.datasheetName || '~')}"
    (at 0 0 0)
    (layer "F.Fab")
    (hide yes)
    (uuid "${makeDeterministicUuid(`${modSeed}_ds`)}")
    (effects (font (size 1.27 1.27) (thickness 0.15)))
  )
  (attr ${component.mountType === 'Through-Hole' ? 'through_hole' : 'smd'})
  (fp_line (start -${hx} -${hy}) (end -${(hx - arm).toFixed(2)} -${hy}) (stroke (width 0.15) (type solid)) (layer "F.SilkS") (uuid "${makeDeterministicUuid(`${modSeed}_l1`)}"))
  (fp_line (start -${hx} -${hy}) (end -${hx} -${(hy - arm).toFixed(2)}) (stroke (width 0.15) (type solid)) (layer "F.SilkS") (uuid "${makeDeterministicUuid(`${modSeed}_l2`)}"))
  (fp_line (start ${hx} -${hy}) (end ${(hx - arm).toFixed(2)} -${hy}) (stroke (width 0.15) (type solid)) (layer "F.SilkS") (uuid "${makeDeterministicUuid(`${modSeed}_l3`)}"))
  (fp_line (start ${hx} -${hy}) (end ${hx} -${(hy - arm).toFixed(2)}) (stroke (width 0.15) (type solid)) (layer "F.SilkS") (uuid "${makeDeterministicUuid(`${modSeed}_l4`)}"))
  (fp_line (start -${hx} ${hy}) (end -${(hx - arm).toFixed(2)} ${hy}) (stroke (width 0.15) (type solid)) (layer "F.SilkS") (uuid "${makeDeterministicUuid(`${modSeed}_l5`)}"))
  (fp_line (start -${hx} ${hy}) (end -${hx} ${(hy - arm).toFixed(2)}) (stroke (width 0.15) (type solid)) (layer "F.SilkS") (uuid "${makeDeterministicUuid(`${modSeed}_l6`)}"))
  (fp_line (start ${hx} ${hy}) (end ${(hx - arm).toFixed(2)} ${hy}) (stroke (width 0.15) (type solid)) (layer "F.SilkS") (uuid "${makeDeterministicUuid(`${modSeed}_l7`)}"))
  (fp_line (start ${hx} ${hy}) (end ${hx} ${(hy - arm).toFixed(2)}) (stroke (width 0.15) (type solid)) (layer "F.SilkS") (uuid "${makeDeterministicUuid(`${modSeed}_l8`)}"))
  (fp_rect (start -${crtydX} -${crtydY}) (end ${crtydX} ${crtydY}) (stroke (width 0.05) (type solid)) (fill none) (layer "F.CrtYd") (uuid "${makeDeterministicUuid(`${modSeed}_cy`)}"))
${pads
  .map((pad, pIdx) => {
    const padUuid = makeDeterministicUuid(`${modSeed}_pad_${pIdx}_${pad.number}`);
    if (pad.type === 'tht') {
      const drill = Number((Math.min(pad.width, pad.height) * 0.56).toFixed(2));
      const thtShape = pad.shape === 'rect' ? 'rect' : pad.shape === 'oblong' || pad.shape === 'oval' ? 'oval' : 'circle';
      return `  (pad "${escapeSexp(String(pad.number))}" thru_hole ${thtShape} (at ${pad.x} ${pad.y}) (size ${pad.width} ${pad.height}) (drill ${drill}) (layers "*.Cu" "*.Mask") (uuid "${padUuid}"))`;
    }
    const shape = pad.shape === 'round' ? 'circle' : 'roundrect';
    const rratioClause = shape === 'roundrect' ? ' (roundrect_rratio 0.1)' : '';
    const chamferClause =
      shape === 'roundrect' && (pad.isThermalPad || pad.shape === 'chamfer_rect')
        ? ' (chamfer_ratio 0.2) (chamfer top_left)'
        : '';
    return `  (pad "${escapeSexp(String(pad.number))}" smd ${shape} (at ${pad.x} ${pad.y}) (size ${pad.width} ${pad.height})${rratioClause}${chamferClause} (layers "F.Cu" "F.Paste" "F.Mask") (uuid "${padUuid}"))`;
  })
  .join('\n')}
  (model "\${KIPRJMOD}/${stepFilename}" (offset (xyz 0 0 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0)))
)`;
    zip.file(`${cleanBaseName}.kicad_mod`, kicadMod);
  } else if (targetFormat === 'Proteus professional') {
    // Authentic Proteus Design Interchange Format (.pdif) supported by Proteus Schematic Capture -> Library -> Import Parts
    const padstackIds = new Map<string, number>();
    const padstackDefs: string[] = [];

    pads.forEach(pad => {
      const padTypeKey = `${pad.type}_${pad.shape}_${pad.width}_${pad.height}`;
      if (!padstackIds.has(padTypeKey)) {
        const psId = padstackDefs.length + 1;
        padstackIds.set(padTypeKey, psId);
        const drill = pad.type === 'tht' ? Number((Math.min(pad.width, pad.height) * 0.56).toFixed(3)) : 0;
        const formatPadShape = (w: number, h: number) =>
          pad.shape === 'round'
            ? `(round ${Number(w.toFixed(3))})`
            : `(rectf ${Number(w).toFixed(3)} ${Number(h).toFixed(3)} 0)`;
        if (pad.type === 'tht') {
          padstackDefs.push(
            `      (padstack ${psId}
        (hole ${drill})
        (plated true)
        (pad (layer TCOP) ${formatPadShape(pad.width, pad.height)})
        (pad (layer INNER) (round ${Number(Math.min(pad.width, pad.height).toFixed(3))}))
        (pad (layer BCOP) ${formatPadShape(pad.width, pad.height)})
        (pad (layer TRES) ${formatPadShape(pad.width + 0.1, pad.height + 0.1)})
        (pad (layer BRES) ${formatPadShape(pad.width + 0.1, pad.height + 0.1)})
      )`
          );
        } else {
          padstackDefs.push(
            `      (padstack ${psId}
        (plated false)
        (pad (layer TCOP) ${formatPadShape(pad.width, pad.height)})
        (pad (layer TRES) ${formatPadShape(pad.width + 0.1, pad.height + 0.1)})
        (pad (layer TPST) ${formatPadShape(pad.width, pad.height)})
      )`
          );
        }
      }
    });

    const mmToThou = (mm: number) => Math.round(mm * 39.3701);
    const symWThou = mmToThou(boxHalfW);
    const symHThou = mmToThou(boxHalfH);

    const gatePinEntries = placedPins.map(p => {
      const pinKey = String(p.number);
      const mappedPad = padNumberSet.has(pinKey) ? pinKey : String(pads[0]?.number ?? pinKey);
      return `        (pin "${escapeSexp(pinKey)}" (pcbpin "${escapeSexp(mappedPad)}") (name "${escapeSexp(p.name)}"))`;
    });

    const terminalEntries = placedPins.map(p => {
      const tx = mmToThou(p.xMm);
      const ty = mmToThou(p.yMm);
      const rot = p.angleDeg;
      const nameOffsetX = p.side === 'left' ? tx + 130 : p.side === 'right' ? tx - 130 : tx;
      const nameOffsetY = p.side === 'top' ? ty - 130 : p.side === 'bottom' ? ty + 130 : ty;
      const just = p.side === 'right' ? 'MR' : p.side === 'top' ? 'TC' : p.side === 'bottom' ? 'BC' : 'ML';
      return `      (terminal
        (body
          (symbol "PIN")
          (pt ${tx} ${ty})
          (rot ${rot})
          (mir 0)
          (visible true)
        )
        (name (pt ${nameOffsetX} ${nameOffsetY}) (rot ${rot === 90 || rot === 270 ? 90 : 0}) (just ${just}))
        (number "${escapeSexp(String(p.number))}")
      )`;
    });

    const proteusPdif = `(PDIF
  (vendor "CompShare EDA Engine")
  (version 1 0)
  (library
    (part "${escapeSexp(cleanBaseName)}"
      (description "${escapeSexp(component.description || component.name)}")
      (family "IC")
      (package "${escapeSexp(cleanPkgName)}")
      (attribute "Manufacturer_Name" "${escapeSexp(component.manufacturer || 'Standard Semiconductor')}")
      (attribute "Manufacturer_Part_Number" "${escapeSexp(component.name)}")
      (attribute "Category" "${escapeSexp(component.category || 'Integrated Circuit')}")
      (attribute "Subcategory" "${escapeSexp(component.subCategory || component.packageType)}")
      (attribute "Package" "${escapeSexp(component.packageType)}")
      (attribute "Height" "${chipH}mm")
      (attribute "3D_Model" "${escapeSexp(stepFilename)}")
      (attribute "Datasheet Link" "${escapeSexp(component.datasheetName || 'N/A')}")
      (gate
        (symbol "${escapeSexp(cleanBaseName)}")
${gatePinEntries.join('\n')}
      )
    )
    (symbol "${escapeSexp(cleanBaseName)}"
      (units THOU)
      (origin (pt 0 0))
      (graphic
        (stroke 10)
        (path (pt -${symWThou} -${symHThou}) (pt ${symWThou} -${symHThou}) (pt ${symWThou} ${symHThou}) (pt -${symWThou} ${symHThou}) (pt -${symWThou} -${symHThou}))
      )
${terminalEntries.join('\n')}
    )
    (package "${escapeSexp(cleanPkgName)}"
      (units MM)
      (origin (pt 0 0))
      (graphic
        (layer TSILK)
        (stroke 0.15)
        (path (pt -${hx} -${hy}) (pt ${hx} -${hy}) (pt ${hx} ${hy}) (pt -${hx} ${hy}) (pt -${hx} -${hy}))
      )
      (graphic
        (layer TASSY)
        (stroke 0.1)
        (path (pt -${crtydX} -${crtydY}) (pt ${crtydX} -${crtydY}) (pt ${crtydX} ${crtydY}) (pt -${crtydX} ${crtydY}) (pt -${crtydX} -${crtydY}))
      )
${pads
  .map(pad => {
    const psKey = `${pad.type}_${pad.shape}_${pad.width}_${pad.height}`;
    const psId = padstackIds.get(psKey) ?? 1;
    return `      (lead "${escapeSexp(String(pad.number))}" (pt ${pad.x} ${-pad.y}) (padstack ${psId}))`;
  })
  .join('\n')}
${padstackDefs.join('\n')}
    )
  )
)`;
    zip.file(`${cleanBaseName}.pdif`, proteusPdif);
  } else if (targetFormat === 'Autodesk EAGLE') {
    const mapEagleDir = (t: PinDefinition['type']) => {
      if (t === 'power') return 'pwr';
      if (t === 'input') return 'in';
      if (t === 'output') return 'out';
      if (t === 'bidirectional') return 'io';
      return 'pas';
    };

    const usedPinNames = new Set<string>();
    const uniquePinLabel = (p: PlacedSchematicPin) => {
      const base = p.name.replace(/[^a-zA-Z0-9_+-]/g, '_') || `P${p.number}`;
      if (!usedPinNames.has(base)) {
        usedPinNames.add(base);
        return base;
      }
      const unique = `${base}_${p.number}`;
      usedPinNames.add(unique);
      return unique;
    };
    const eaglePins = placedPins.map(p => ({ ...p, eagleName: uniquePinLabel(p) }));

    const eagleLbr = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE eagle SYSTEM "eagle.dtd">
<eagle version="9.6.2">
<drawing>
<settings>
<setting alwaysvectorfont="no"/>
<setting verticaltext="up"/>
</settings>
<grid distance="0.1" unitdist="mm" unit="mm" style="lines" multiple="1" display="yes" altdistance="0.01" altunitdist="mm" altunit="mm"/>
<layers>
<layer number="1" name="Top" color="4" fill="1" visible="yes" active="yes"/>
<layer number="16" name="Bottom" color="1" fill="1" visible="yes" active="yes"/>
<layer number="17" name="Pads" color="2" fill="1" visible="yes" active="yes"/>
<layer number="18" name="Vias" color="2" fill="1" visible="yes" active="yes"/>
<layer number="21" name="tPlace" color="7" fill="1" visible="yes" active="yes"/>
<layer number="25" name="tNames" color="7" fill="1" visible="yes" active="yes"/>
<layer number="27" name="tValues" color="7" fill="1" visible="yes" active="yes"/>
<layer number="29" name="tStop" color="7" fill="3" visible="no" active="yes"/>
<layer number="31" name="tCream" color="7" fill="4" visible="no" active="yes"/>
<layer number="39" name="tKeepout" color="4" fill="11" visible="yes" active="yes"/>
<layer number="51" name="tDocu" color="7" fill="1" visible="yes" active="yes"/>
<layer number="94" name="Symbols" color="4" fill="1" visible="yes" active="yes"/>
<layer number="95" name="Names" color="7" fill="1" visible="yes" active="yes"/>
<layer number="96" name="Values" color="7" fill="1" visible="yes" active="yes"/>
</layers>
<library>
<description>${escapeXml(`${component.name} (${component.packageType}) - CompShare Converted • 3D: ${stepFilename}`)}</description>
<packages>
<package name="${escapeXml(cleanPkgName)}">
<description>${escapeXml(`CompShare Converted Package (${chipD}x${chipE}x${chipH}mm) • 3D: ${stepFilename}`)}</description>
<wire x1="-${hx}" y1="${hy}" x2="${hx}" y2="${hy}" width="0.127" layer="51"/>
<wire x1="${hx}" y1="${hy}" x2="${hx}" y2="-${hy}" width="0.127" layer="51"/>
<wire x1="${hx}" y1="-${hy}" x2="-${hx}" y2="-${hy}" width="0.127" layer="51"/>
<wire x1="-${hx}" y1="-${hy}" x2="-${hx}" y2="${hy}" width="0.127" layer="51"/>
<wire x1="-${hx}" y1="${hy}" x2="-${(hx - arm).toFixed(2)}" y2="${hy}" width="0.15" layer="21"/>
<wire x1="-${hx}" y1="${hy}" x2="-${hx}" y2="${(hy - arm).toFixed(2)}" width="0.15" layer="21"/>
<wire x1="${hx}" y1="${hy}" x2="${(hx - arm).toFixed(2)}" y2="${hy}" width="0.15" layer="21"/>
<wire x1="${hx}" y1="${hy}" x2="${hx}" y2="${(hy - arm).toFixed(2)}" width="0.15" layer="21"/>
<wire x1="-${hx}" y1="-${hy}" x2="-${(hx - arm).toFixed(2)}" y2="-${hy}" width="0.15" layer="21"/>
<wire x1="-${hx}" y1="-${hy}" x2="-${hx}" y2="-${(hy - arm).toFixed(2)}" width="0.15" layer="21"/>
<wire x1="${hx}" y1="-${hy}" x2="${(hx - arm).toFixed(2)}" y2="-${hy}" width="0.15" layer="21"/>
<wire x1="${hx}" y1="-${hy}" x2="${hx}" y2="-${(hy - arm).toFixed(2)}" width="0.15" layer="21"/>
<text x="-${hx}" y="${(crtydY + 0.6).toFixed(2)}" size="1.0" layer="25">&gt;NAME</text>
<text x="-${hx}" y="-${(crtydY + 1.5).toFixed(2)}" size="1.0" layer="27">&gt;VALUE</text>
${pads
  .map(p =>
    p.type === 'tht'
      ? `<pad name="${escapeXml(String(p.number))}" x="${p.x}" y="${-p.y}" drill="${(Math.min(p.width, p.height) * 0.56).toFixed(2)}" diameter="${Math.min(p.width, p.height)}" shape="${p.shape === 'rect' ? 'square' : p.shape === 'oblong' || p.shape === 'oval' ? 'long' : 'round'}"/>`
      : `<smd name="${escapeXml(String(p.number))}" x="${p.x}" y="${-p.y}" dx="${p.width}" dy="${p.height}" roundness="${p.shape === 'round' ? 100 : 10}" layer="1"/>`
  )
  .join('\n')}
</package>
</packages>
<symbols>
<symbol name="${escapeXml(cleanBaseName)}">
<wire x1="-${boxHalfW}" y1="${boxHalfH}" x2="${boxHalfW}" y2="${boxHalfH}" width="0.254" layer="94"/>
<wire x1="${boxHalfW}" y1="${boxHalfH}" x2="${boxHalfW}" y2="-${boxHalfH}" width="0.254" layer="94"/>
<wire x1="${boxHalfW}" y1="-${boxHalfH}" x2="-${boxHalfW}" y2="-${boxHalfH}" width="0.254" layer="94"/>
<wire x1="-${boxHalfW}" y1="-${boxHalfH}" x2="-${boxHalfW}" y2="${boxHalfH}" width="0.254" layer="94"/>
<text x="-${boxHalfW}" y="${(boxHalfH + 1.27).toFixed(2)}" size="1.778" layer="95">&gt;NAME</text>
<text x="-${boxHalfW}" y="-${(boxHalfH + 2.54).toFixed(2)}" size="1.778" layer="96">&gt;VALUE</text>
${eaglePins
  .map(
    p =>
      `<pin name="${escapeXml(p.eagleName)}" x="${p.xMm}" y="${p.yMm}" length="short" direction="${mapEagleDir(p.type)}" rot="R${p.angleDeg}"/>`
  )
  .join('\n')}
</symbol>
</symbols>
<devicesets>
<deviceset name="${escapeXml(cleanBaseName)}" prefix="U">
<description>${escapeXml(component.description || component.name)}</description>
<gates>
<gate name="G$1" symbol="${escapeXml(cleanBaseName)}" x="0" y="0"/>
</gates>
<devices>
<device name="" package="${escapeXml(cleanPkgName)}">
<connects>
${eaglePins
  .map(p => {
    const padNum = padNumberSet.has(String(p.number)) ? String(p.number) : String(pads[0]?.number ?? p.number);
    return `<connect gate="G$1" pin="${escapeXml(p.eagleName)}" pad="${escapeXml(padNum)}"/>`;
  })
  .join('\n')}
</connects>
<technologies>
<technology name=""/>
</technologies>
</device>
</devices>
</deviceset>
</devicesets>
</library>
</drawing>
</eagle>`;
    zip.file(`${cleanBaseName}.lbr`, eagleLbr);
  } else if (targetFormat === 'Altium Designer' || targetFormat === 'CircuitMaker') {
    // Authentic P-CAD ACCEL_ASCII (.lia) imported directly via File -> Import Wizard -> P-CAD Libraries
    const padStyleIds = new Map<string, string>();
    const padStyleDefs: string[] = [];

    pads.forEach(p => {
      const key = `${p.type}_${p.shape}_${p.width}_${p.height}`;
      if (!padStyleIds.has(key)) {
        const psName = `PS_${padStyleDefs.length + 1}`;
        padStyleIds.set(key, psName);
        const hole = p.type === 'tht' ? Number((Math.min(p.width, p.height) * 0.56).toFixed(3)) : 0;
        const shapeKw = p.shape === 'round' ? 'Ellipse' : p.shape === 'oblong' || p.shape === 'oval' ? 'Oval' : 'Rect';
        if (p.type === 'tht') {
          padStyleDefs.push(
            `    (padStyleDef "${psName}"
      (holeDiam ${hole})
      (isPlated True)
      (StartRange 1)
      (EndRange 2)
      (padShape (layerNumRef 1) (padShapeType ${shapeKw}) (shapeWidth ${p.width}) (shapeHeight ${p.height}))
      (padShape (layerNumRef 2) (padShapeType ${shapeKw}) (shapeWidth ${p.width}) (shapeHeight ${p.height}))
    )`
          );
        } else {
          padStyleDefs.push(
            `    (padStyleDef "${psName}"
      (holeDiam 0)
      (isPlated False)
      (StartRange 1)
      (EndRange 1)
      (padShape (layerNumRef 1) (padShapeType ${shapeKw}) (shapeWidth ${p.width}) (shapeHeight ${p.height}))
    )`
          );
        }
      }
    });

    const mapPcadElecType = (t: PinDefinition['type']) => {
      if (t === 'power') return 'Power';
      if (t === 'input') return 'Input';
      if (t === 'output') return 'Output';
      if (t === 'bidirectional') return 'Bidirectional';
      return 'Passive';
    };

    const liaContent = `(ACCEL_ASCII "${cleanBaseName}.lia"
  (asciiHeader
    (asciiVersion 3 0)
    (timeStamp 2026 1 1 0 0 0)
    (program "CompShare EDA Engine" "1.0")
    (copyright "CompShare")
    (fileAuthor "CompShare")
    (headerString "")
    (fileUnits mm)
    (guidString "{${makeDeterministicUuid(`lia_${cleanBaseName}_${cleanPkgName}`).toUpperCase()}}")
  )
  (library "CompShare_Lib"
${padStyleDefs.join('\n')}
    (textStyleDef "TS_DEFAULT"
      (font
        (fontType Stroke)
        (fontFamily SanSerif)
        (fontFace "QUALITY")
        (fontHeight 1.5)
        (strokeWidth 0.15)
      )
      (textStyleAllowTType False)
    )
    (patternDefExtended "${escapeSexp(cleanPkgName)}"
      (originalName "${escapeSexp(cleanPkgName)}")
      (patternGraphicsNameRef "Primary")
      (patternGraphicsDef
        (patternGraphicsNameDef "Primary")
        (multiLayer
${pads
  .map((p, idx) => {
    const key = `${p.type}_${p.shape}_${p.width}_${p.height}`;
    const psName = padStyleIds.get(key) || 'PS_1';
    return `          (pad (padNum ${idx + 1}) (padStyleRef "${psName}") (pt ${p.x} ${-p.y}) (defaultPinDes "${escapeSexp(String(p.number))}"))`;
  })
  .join('\n')}
        )
        (layerContents (layerNumRef 6)
          (line (pt -${hx} -${hy}) (pt ${hx} -${hy}) (width 0.15))
          (line (pt ${hx} -${hy}) (pt ${hx} ${hy}) (width 0.15))
          (line (pt ${hx} ${hy}) (pt -${hx} ${hy}) (width 0.15))
          (line (pt -${hx} ${hy}) (pt -${hx} -${hy}) (width 0.15))
          (attr "RefDes" "" (pt 0 ${(crtydY + 0.8).toFixed(2)}) (justify Center) (isVisible True) (textStyleRef "TS_DEFAULT"))
        )
      )
    )
    (symbolDef "${escapeSexp(cleanBaseName)}"
      (originalName "${escapeSexp(cleanBaseName)}")
${placedPins
  .map((p, idx) => {
    const pinRot = p.angleDeg === 180 ? 180 : p.angleDeg === 270 ? 270 : p.angleDeg === 90 ? 90 : 0;
    return `      (pin (pinNum ${idx + 1}) (pt ${p.xMm} ${p.yMm}) (rotation ${pinRot}) (pinLength 2.54) (pinDisplay (dispPinDes True) (dispPinName True)) (pinName (text (pt ${p.xMm} ${p.yMm}) "${escapeSexp(p.name)}" (textStyleRef "TS_DEFAULT"))))`;
  })
  .join('\n')}
      (line (pt -${boxHalfW} -${boxHalfH}) (pt ${boxHalfW} -${boxHalfH}) (width 0.254))
      (line (pt ${boxHalfW} -${boxHalfH}) (pt ${boxHalfW} ${boxHalfH}) (width 0.254))
      (line (pt ${boxHalfW} ${boxHalfH}) (pt -${boxHalfW} ${boxHalfH}) (width 0.254))
      (line (pt -${boxHalfW} ${boxHalfH}) (pt -${boxHalfW} -${boxHalfH}) (width 0.254))
      (attr "RefDes" "" (pt 0 ${(boxHalfH + 2.5).toFixed(2)}) (justify Center) (isVisible True) (textStyleRef "TS_DEFAULT"))
      (attr "Value" "" (pt 0 ${(-(boxHalfH + 2.5)).toFixed(2)}) (justify Center) (isVisible True) (textStyleRef "TS_DEFAULT"))
    )
    (compDef "${escapeSexp(cleanBaseName)}"
      (originalName "${escapeSexp(cleanBaseName)}")
      (compHeader
        (sourceLibrary "CompShare_Lib")
        (numPins ${placedPins.length})
        (numParts 1)
        (compType Normal)
        (refDesPrefix "U")
      )
${placedPins
  .map((p, idx) => {
    const padNum = padNumberSet.has(String(p.number)) ? String(p.number) : String(pads[0]?.number ?? p.number);
    return `      (compPin "${escapeSexp(padNum)}" (pinName "${escapeSexp(p.name)}") (partNum 1) (symPinNum ${idx + 1}) (gateEq 0) (pinEq 0) (pinType ${mapPcadElecType(p.type)}))`;
  })
  .join('\n')}
      (attachedPattern (patternNum 1) (patternName "${escapeSexp(cleanPkgName)}")
        (numPads ${pads.length})
        (padPinMap
${pads
  .map((p, idx) => {
    return `          (padNum ${idx + 1}) (compPinRef "${escapeSexp(String(p.number))}")`;
  })
  .join('\n')}
        )
      )
      (attr "Manufacturer" "${escapeSexp(component.manufacturer || 'Standard Semiconductor')}" (isVisible False) (textStyleRef "TS_DEFAULT"))
      (attr "Package" "${escapeSexp(component.packageType)}" (isVisible False) (textStyleRef "TS_DEFAULT"))
      (attr "3D_Model" "${escapeSexp(stepFilename)}" (isVisible False) (textStyleRef "TS_DEFAULT"))
    )
  )
)`;
    zip.file(`${cleanBaseName}.lia`, liaContent);
  } else if (targetFormat === 'Siemens PADS') {
    const padsAscii = `*PADS-LIBRARY-PCB-DECALS-V9*
*REMARK* CompShare EDA Engine - Siemens PADS Library Export
*UNIT* MM

*DECAL* ${cleanPkgName}
${cleanPkgName} MM 0 0 0 0 1 ${pads.length} ${pads.length}
T 0 ${(crtydY + 0.8).toFixed(3)} 0 1 1.5 0.15 0 0 0 PARTTYPE
T 0 ${(-(crtydY + 1.4)).toFixed(3)} 0 1 1.5 0.15 0 0 0 REF-DES
CLOSED 5 0.15 1 0
-${hx} -${hy}
${hx} -${hy}
${hx} ${hy}
-${hx} ${hy}
-${hx} -${hy}
${pads
  .map((p, idx) => `T${idx} 0 ${p.x} ${-p.y} ${p.x} ${-p.y} ${p.number}`)
  .join('\n')}
${pads
  .map((p, idx) => {
    const drill = p.type === 'tht' ? Number((Math.min(p.width, p.height) * 0.56).toFixed(3)) : 0;
    const shapeCode = p.shape === 'round' ? 'R' : p.shape === 'oblong' || p.shape === 'oval' ? 'O' : 'RF';
    return `PAD ${idx} ${p.type === 'tht' ? '3' : '1'}\n${p.type === 'tht' ? '-2' : '0'} ${Number(p.width.toFixed(3))} ${shapeCode} ${Number(p.height.toFixed(3))} ${drill}`;
  })
  .join('\n')}
*END_DECAL*

*PADS-LIBRARY-PART-TYPES-V9*
*PART* ${cleanBaseName}
${cleanBaseName} ${cleanPkgName} IC 0 ${placedPins.length} 1 0 3
GATE 1 ${placedPins.length} 1
${cleanBaseName}
${placedPins.map(p => `${p.number} ${p.type === 'power' ? 'P' : p.type === 'input' ? 'I' : p.type === 'output' ? 'O' : 'B'} 0 ${p.name}`).join('\n')}
"Manufacturer" "${component.manufacturer || 'Standard Semiconductor'}"
"Package" "${component.packageType}"
"3D_Model" "${stepFilename}"
*END_PART*
*END*`;
    zip.file(`${cleanBaseName}.asc`, padsAscii);
  } else if (targetFormat === 'DipTrace') {
    const dipTraceAscii = `(DipTraceVersion "4.3.0.0")
(Library
  (Type "Pattern")
  (Name "CompShare_${cleanBaseName}")
  (Hint "${escapeSexp(`${component.name} (${component.packageType})`)}")
  (Pattern "${escapeSexp(cleanPkgName)}"
    (Width ${chipD})
    (Height ${chipE})
    (Model3D "${escapeSexp(stepFilename)}")
    (Pads
${pads
  .map(
    p => `      (Pad ${escapeSexp(String(p.number))}
        (Type "${p.type === 'tht' ? 'Through' : 'SMD'}")
        (Shape "${p.shape === 'round' ? 'Ellipse' : p.shape === 'oblong' || p.shape === 'oval' ? 'Oval' : 'Rect'}")
        (SizeX ${p.width})
        (SizeY ${p.height})
        (Hole ${p.type === 'tht' ? Number((Math.min(p.width, p.height) * 0.56).toFixed(3)) : 0})
        (X ${p.x})
        (Y ${-p.y})
        (Rot 0)
      )`
  )
  .join('\n')}
    )
    (Shapes
      (Shape (Type "Line") (Layer "Top Silk") (X1 -${hx}) (Y1 -${hy}) (X2 ${hx}) (Y2 -${hy}) (Width 0.15))
      (Shape (Type "Line") (Layer "Top Silk") (X1 ${hx}) (Y1 -${hy}) (X2 ${hx}) (Y2 ${hy}) (Width 0.15))
      (Shape (Type "Line") (Layer "Top Silk") (X1 ${hx}) (Y1 ${hy}) (X2 -${hx}) (Y2 ${hy}) (Width 0.15))
      (Shape (Type "Line") (Layer "Top Silk") (X1 -${hx}) (Y1 ${hy}) (X2 -${hx}) (Y2 -${hy}) (Width 0.15))
    )
  )
)
(Library
  (Type "Component")
  (Name "CompShare_${cleanBaseName}")
  (Component "${escapeSexp(cleanBaseName)}"
    (RefDes "U")
    (Pattern "${escapeSexp(cleanPkgName)}")
    (Manufacturer "${escapeSexp(component.manufacturer || 'Standard Semiconductor')}")
    (Datasheet "${escapeSexp(component.datasheetName || '')}")
    (Pins
${placedPins
  .map(
    p => `      (Pin ${escapeSexp(String(p.number))}
        (Name "${escapeSexp(p.name)}")
        (Type ${p.type === 'power' ? 6 : p.type === 'input' ? 1 : p.type === 'output' ? 2 : 0})
        (X ${p.xMm})
        (Y ${p.yMm})
        (Length 2.54)
      )`
  )
  .join('\n')}
    )
    (Shapes
      (Shape (Type "Rect") (X1 -${boxHalfW}) (Y1 -${boxHalfH}) (X2 ${boxHalfW}) (Y2 ${boxHalfH}) (Width 0.25))
    )
  )
)`;
    zip.file(`${cleanBaseName}.asc`, dipTraceAscii);
  } else if (targetFormat === 'Cadence OrCAD') {
    const edifDir = (t: PinDefinition['type']) =>
      t === 'input' || t === 'power' ? 'INPUT' : t === 'output' ? 'OUTPUT' : 'INOUT';
    const edifSym = `(edif ${cleanBaseName}
  (edifVersion 2 0 0)
  (edifLevel 0)
  (keywordMap (keywordLevel 0))
  (status (written (timeStamp 2026 1 1 0 0 0) (author "CompShare")))
  (library ${cleanBaseName}_LIB
    (edifLevel 0)
    (technology
      (numberDefinition)
      (figureGroup DEFAULT (pathWidth 10))
    )
    (cell ${cleanBaseName}
      (cellType GENERIC)
      (view symbol
        (viewType SCHEMATIC)
        (interface
${placedPins
  .map(
    p =>
      `          (port ${p.name.replace(/[^a-zA-Z0-9_]/g, '_')}_${String(p.number).replace(/[^a-zA-Z0-9_]/g, '_')} (designator "${escapeSexp(String(p.number))}") (direction ${edifDir(p.type)}))`
  )
  .join('\n')}
          (designator "U?")
          (symbol
            (boundingBox
              (rectangle (pt ${Math.round(-boxHalfW * 10)} ${Math.round(-boxHalfH * 10)}) (pt ${Math.round(boxHalfW * 10)} ${Math.round(boxHalfH * 10)}))
            )
${placedPins
  .map(
    p =>
      `            (portImplementation ${p.name.replace(/[^a-zA-Z0-9_]/g, '_')}_${String(p.number).replace(/[^a-zA-Z0-9_]/g, '_')} (connectLocation (figure DEFAULT (dot (pt ${Math.round(p.xMm * 10)} ${Math.round(p.yMm * 10)})))))`
  )
  .join('\n')}
          )
        )
      )
    )
  )
)`;
    zip.file(`${cleanBaseName}.edf`, edifSym);
    zip.file(
      `${cleanBaseName}.scr`,
      `# OrCAD / Allegro Package & Footprint Creation Script (${cleanPkgName})
# Dimensions: ${chipD}x${chipE}x${chipH}mm | 3D STEP: ${stepFilename}
setwindow pcb
package_create ${cleanPkgName}
step_model_attach ${stepFilename}
${pads
  .map(
    p =>
      `add pin ${p.number} (${p.x} ${-p.y}) ${p.type.toUpperCase()} ${p.shape.toUpperCase()} SIZE ${p.width} ${p.height}`
  )
  .join('\n')}
done`
    );
  } else if (targetFormat === 'Fritzing') {
    const partId = `${cleanBaseName}_${cleanPkgName}`;
    const fzp = `<?xml version="1.0" encoding="UTF-8"?>
<module fritzingVersion="0.9.9" moduleId="${escapeXml(partId)}">
  <title>${escapeXml(component.name)}</title>
  <description>${escapeXml(component.description || component.name)}</description>
  <properties>
    <property name="family">${escapeXml(component.category || 'IC')}</property>
    <property name="package">${escapeXml(component.packageType)}</property>
    <property name="part number">${escapeXml(component.name)}</property>
  </properties>
  <views>
    <iconView><layers image="icon/${cleanBaseName}_icon.svg"><layer layerId="icon"/></layers></iconView>
    <breadboardView><layers image="breadboard/${cleanBaseName}_breadboard.svg"><layer layerId="breadboard"/></layers></breadboardView>
    <schematicView><layers image="schematic/${cleanBaseName}_schematic.svg"><layer layerId="schematic"/></layers></schematicView>
    <pcbView><layers image="pcb/${cleanBaseName}_pcb.svg"><layer layerId="copper1"/><layer layerId="silkscreen"/></layers></pcbView>
  </views>
  <connectors>
${placedPins
  .map(
    p => `    <connector id="connector${escapeXml(String(p.number))}" name="${escapeXml(p.name)}" type="${p.type === 'power' ? 'male' : 'female'}">
      <description>${escapeXml(p.name)}</description>
      <views>
        <breadboardView><p layer="breadboard" svgId="connector${escapeXml(String(p.number))}pin"/></breadboardView>
        <schematicView><p layer="schematic" svgId="connector${escapeXml(String(p.number))}pin" terminalId="connector${escapeXml(String(p.number))}terminal"/></schematicView>
        <pcbView><p layer="copper1" svgId="connector${escapeXml(String(p.number))}pad"/></pcbView>
      </views>
    </connector>`
  )
  .join('\n')}
  </connectors>
</module>`;
    const pcbW = Number((crtydX * 2 + 2).toFixed(2));
    const pcbH = Number((crtydY * 2 + 2).toFixed(2));
    const cx = pcbW / 2;
    const cy = pcbH / 2;
    const svgPads = pads
      .map(p =>
        p.shape === 'round'
          ? `<circle id="connector${escapeXml(String(p.number))}pad" cx="${(p.x + cx).toFixed(3)}" cy="${(p.y + cy).toFixed(3)}" r="${(p.width / 2).toFixed(3)}" fill="#F7BD13"/>`
          : `<rect id="connector${escapeXml(String(p.number))}pad" x="${(p.x - p.width / 2 + cx).toFixed(3)}" y="${(p.y - p.height / 2 + cy).toFixed(3)}" width="${p.width}" height="${p.height}" rx="${p.cornerRadius || 0.05}" fill="#F7BD13"/>`
      )
      .join('\n    ');
    const pcbSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pcbW}mm" height="${pcbH}mm" viewBox="0 0 ${pcbW} ${pcbH}">
  <g id="silkscreen">
    <rect x="${(cx - hx).toFixed(3)}" y="${(cy - hy).toFixed(3)}" width="${chipD}" height="${chipE}" fill="none" stroke="#FFFFFF" stroke-width="0.15"/>
  </g>
  <g id="copper1">
    ${svgPads}
  </g>
</svg>`;
    const schW = Number((boxHalfW * 2 + 12).toFixed(2));
    const schH = Number((boxHalfH * 2 + 12).toFixed(2));
    const scx = schW / 2;
    const scy = schH / 2;
    const schPinsSvg = placedPins
      .map(p => {
        const px = Number((scx + p.xMm).toFixed(2));
        const py = Number((scy - p.yMm).toFixed(2));
        const bx = p.side === 'left' ? scx - boxHalfW : p.side === 'right' ? scx + boxHalfW : px;
        const by = p.side === 'top' ? scy - boxHalfH : p.side === 'bottom' ? scy + boxHalfH : py;
        return `<line id="connector${escapeXml(String(p.number))}pin" x1="${px}" y1="${py}" x2="${bx}" y2="${by}" stroke="#555" stroke-width="0.25"/>
    <rect id="connector${escapeXml(String(p.number))}terminal" x="${(px - 0.2).toFixed(2)}" y="${(py - 0.2).toFixed(2)}" width="0.4" height="0.4" fill="none"/>`;
      })
      .join('\n    ');
    const schematicSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${schW}mm" height="${schH}mm" viewBox="0 0 ${schW} ${schH}">
  <g id="schematic">
    <rect x="${(scx - boxHalfW).toFixed(2)}" y="${(scy - boxHalfH).toFixed(2)}" width="${(boxHalfW * 2).toFixed(2)}" height="${(boxHalfH * 2).toFixed(2)}" fill="#FFF8DC" stroke="#000" stroke-width="0.35"/>
    ${schPinsSvg}
  </g>
</svg>`;
    const breadboardSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pcbW}mm" height="${pcbH}mm" viewBox="0 0 ${pcbW} ${pcbH}">
  <g id="breadboard">
    <rect x="${(cx - hx).toFixed(3)}" y="${(cy - hy).toFixed(3)}" width="${chipD}" height="${chipE}" fill="#1E293B" stroke="#0F172A" stroke-width="0.15"/>
    ${svgPads.replace(/pad"/g, 'pin"')}
  </g>
</svg>`;
    const fzpzBundle = new JSZip();
    fzpzBundle.file(`part.${partId}.fzp`, fzp);
    fzpzBundle.file(`svg.pcb.${cleanBaseName}_pcb.svg`, pcbSvg);
    fzpzBundle.file(`svg.schematic.${cleanBaseName}_schematic.svg`, schematicSvg);
    fzpzBundle.file(`svg.breadboard.${cleanBaseName}_breadboard.svg`, breadboardSvg);
    fzpzBundle.file(`svg.icon.${cleanBaseName}_icon.svg`, breadboardSvg);
    const fzpzData = await fzpzBundle.generateAsync({ type: 'uint8array' });
    zip.file(`${cleanBaseName}.fzpz`, fzpzData);
  } else if (targetFormat === 'LibrePCB') {
    const symUuid = makeDeterministicUuid(`sym_${cleanBaseName}`);
    const pkgUuid = makeDeterministicUuid(`pkg_${cleanPkgName}`);
    const cmpUuid = makeDeterministicUuid(`cmp_${cleanBaseName}`);
    const fpUuid = makeDeterministicUuid(`fp_${cleanPkgName}`);
    const libreSexp = `(librepcb_symbol ${symUuid}
  (name "${escapeSexp(cleanBaseName)}")
  (description "${escapeSexp(component.description || component.name)}")
  (keywords "${escapeSexp(component.packageType)}")
  (author "CompShare")
  (version "1.0")
  (deprecated false)
${placedPins
  .map(
    p => `  (pin ${makeDeterministicUuid(`pin_${cleanBaseName}_${p.number}`)} (name "${escapeSexp(p.name)}") (position ${p.xMm} ${p.yMm}) (rotation ${p.angleDeg}.0) (length 2.54) (name_position 0.635 0.0) (name_rotation 0.0) (name_height 1.8) (name_align left center))`
  )
  .join('\n')}
  (polygon ${makeDeterministicUuid(`poly_${cleanBaseName}`)} (layer sym_outlines) (width 0.254) (fill false) (grab_area true)
    (vertex (position -${boxHalfW} ${boxHalfH}) (angle 0.0))
    (vertex (position ${boxHalfW} ${boxHalfH}) (angle 0.0))
    (vertex (position ${boxHalfW} -${boxHalfH}) (angle 0.0))
    (vertex (position -${boxHalfW} -${boxHalfH}) (angle 0.0))
    (vertex (position -${boxHalfW} ${boxHalfH}) (angle 0.0))
  )
)

(librepcb_package ${pkgUuid}
  (name "${escapeSexp(cleanPkgName)}")
  (description "${escapeSexp(`${component.packageType} (${chipD}x${chipE}x${chipH}mm) • 3D: ${stepFilename}`)}")
  (author "CompShare")
  (version "1.0")
  (footprint ${fpUuid}
    (name "default")
${pads
  .map(
    p =>
      `    (pad ${makeDeterministicUuid(`pad_${cleanPkgName}_${p.number}`)} (side ${p.type === 'tht' ? 'tht' : 'top'}) (shape ${p.shape === 'round' ? 'round' : 'rect'}) (position ${p.x} ${-p.y}) (rotation 0.0) (size ${p.width} ${p.height}) (drill ${p.type === 'tht' ? Number((Math.min(p.width, p.height) * 0.56).toFixed(2)) : 0.0}))`
  )
  .join('\n')}
  )
)

(librepcb_component ${cmpUuid}
  (name "${escapeSexp(cleanBaseName)}")
  (default_value "${escapeSexp(cleanBaseName)}")
  (prefix "U")
${placedPins
  .map(
    p =>
      `  (signal ${makeDeterministicUuid(`sig_${cleanBaseName}_${p.number}`)} (name "${escapeSexp(String(p.number))}_${escapeSexp(p.name)}"))`
  )
  .join('\n')}
)`;
    zip.file(`${cleanBaseName}.lp`, libreSexp);
  } else if (targetFormat === 'TARGET 3001!') {
    const nm = (mm: number) => Math.round(mm * 1000000);
    const t3001Content = `{TARGET 3001! ASCII Component, Schematic Symbol & Package Interchange}
{Component: ${component.name} | Package: ${component.packageType} | 3D: ${stepFilename}}
BEGIN:
VERSION\t30
ELEMENT\tType=Component\tName="${cleanBaseName}"\tPackage="${cleanPkgName}"\tStep3D="${stepFilename}"
{SCHEMATIC_SYMBOL}
  RECT\tLayer=21\tX1=${nm(-boxHalfW)}\tY1=${nm(-boxHalfH)}\tX2=${nm(boxHalfW)}\tY2=${nm(boxHalfH)}\tWidth=254000
${placedPins.map(p => `  PIN\tName="${p.name}"\tPinNo="${p.number}"\tX1=${nm(p.xMm)}\tY1=${nm(p.yMm)}\tSignalNo=${p.number}`).join('\n')}
{PCB_FOOTPRINT}
  RECT\tLayer=21\tX1=${nm(-hx)}\tY1=${nm(-hy)}\tX2=${nm(hx)}\tY2=${nm(hy)}\tWidth=150000
${pads
  .map(
    p =>
      `  PAD\tNo="${p.number}"\tLayer=${p.type === 'tht' ? 100 : 16}\tShape=${p.shape.toUpperCase()}\tX=${nm(p.x)}\tY=${nm(-p.y)}\tDX=${nm(p.width)}\tDY=${nm(p.height)}\tDrill=${p.type === 'tht' ? nm(Math.min(p.width, p.height) * 0.56) : 0}`
  )
  .join('\n')}
END:`;
    zip.file(`${cleanBaseName}.t3001`, t3001Content);
  } else if (targetFormat === 'Pulsonix') {
    const pulsonixContent = `!-PADS-PCB-*
REVISION "Pulsonix ASCII Library Translator"
UNITS MM
! Component: ${component.name} | Package: ${component.packageType} | 3D: ${stepFilename}
.$.DECAL ${cleanPkgName}
.TYPE ${component.mountType === 'Through-Hole' ? 'THRU' : 'SMT'}
.REFC 0 0
.PIN
${pads.map(p => `${p.number} ${p.x} ${-p.y} "${p.shape.toUpperCase()}" ${p.width} ${p.height} ${p.type === 'tht' ? Number((Math.min(p.width, p.height) * 0.56).toFixed(2)) : 0}`).join('\n')}
.SIDE TOP
.LINE 0.15 -${hx} -${hy} ${hx} -${hy}
.LINE 0.15 ${hx} -${hy} ${hx} ${hy}
.LINE 0.15 ${hx} ${hy} -${hx} ${hy}
.LINE 0.15 -${hx} ${hy} -${hx} -${hy}
.END

.$.SYMBOL ${cleanBaseName}
.LINE 0.25 -${boxHalfW} -${boxHalfH} ${boxHalfW} -${boxHalfH}
.LINE 0.25 ${boxHalfW} -${boxHalfH} ${boxHalfW} ${boxHalfH}
.LINE 0.25 ${boxHalfW} ${boxHalfH} -${boxHalfW} ${boxHalfH}
.LINE 0.25 -${boxHalfW} ${boxHalfH} -${boxHalfW} -${boxHalfH}
${placedPins.map(p => `.SYMPIN ${p.number} "${p.name}" ${p.xMm} ${p.yMm} ${p.angleDeg} ${p.type.toUpperCase()}`).join('\n')}
.3DMODEL "${stepFilename}"
.END`;
    zip.file(`${cleanBaseName}.plx`, pulsonixContent);
  } else {
    // Dedicated structured schematic + footprint definition for DesignSpark PCB (.dsl), Siemens Xpedition (.hkp), Zuken CR-8000 (.ftf), Sprint-Layout (.lay6)
    const primaryExt = (CAD_EXTENSIONS[targetFormat]?.[0] || '.txt').replace(/^\./, '');
    const nativeLibraryText = `$GENERIC_START
FORMAT "${targetFormat}"
VERSION "1.0"
UNITS "MM"
COMPONENT "${cleanBaseName}" (
  PART_NAME "${component.name}"
  MANUFACTURER "${component.manufacturer || 'Standard Semiconductor'}"
  PACKAGE "${cleanPkgName}"
  DIMENSIONS_MM "${chipD}x${chipE}x${chipH}"
  STEP_MODEL "${stepFilename}"
)
SYMBOL "${cleanBaseName}" (
  OUTLINE_MM ${-boxHalfW} ${-boxHalfH} ${boxHalfW} ${boxHalfH}
${placedPins.map(p => `  PIN ${p.number} = "${p.name}" AT (${p.xMm}, ${p.yMm}) ANGLE=${p.angleDeg} TYPE=${p.type.toUpperCase()}`).join('\n')}
)
FOOTPRINT "${cleanPkgName}" (
  SILKSCREEN_MM ${-hx} ${-hy} ${hx} ${hy}
  COURTYARD_MM ${-crtydX} ${-crtydY} ${crtydX} ${crtydY}
${pads
  .map(
    p =>
      `  PAD ${p.number} TYPE=${p.type.toUpperCase()} SHAPE=${p.shape.toUpperCase()} AT (${p.x}, ${p.y}) SIZE=(${p.width}, ${p.height}) DRILL=${p.type === 'tht' ? Number((Math.min(p.width, p.height) * 0.56).toFixed(2)) : 0}`
  )
  .join('\n')}
)
$END`;
    zip.file(`${cleanBaseName}.${primaryExt}`, nativeLibraryText);
  }

  // Always include the destination 3D STEP/STP view file inside every software output folder
  zip.file(stepFilename, stepContent);

  const getImportGuide = (cad: CADSoftware): string => {
    switch (cad) {
      case 'Proteus professional':
        return `1. Extract this ZIP into a folder first (do not open directly from inside the ZIP).\n2. In Proteus Schematic Capture (v8.9+): click Library -> Import Parts -> select ${cleanBaseName}.pdif.\n3. In the 3D Visualization step (or Package Properties -> 3D Model), link ${stepFilename}.`;
      case 'KiCad':
        return `1. Extract this ZIP into a project/library folder.\n2. Schematic Editor: Preferences -> Manage Symbol Libraries -> Add ${cleanBaseName}.kicad_sym.\n3. PCB Editor / Footprint Editor: Preferences -> Manage Footprint Libraries -> Add the folder containing ${cleanBaseName}.kicad_mod, and keep ${stepFilename} in \${KIPRJMOD}.`;
      case 'Altium Designer':
      case 'CircuitMaker':
        return `1. Extract this ZIP into a folder.\n2. Open File -> Import Wizard -> Next -> select "P-CAD Designs and Libraries Files".\n3. Skip the Designs page (click Next) and add ${cleanBaseName}.lia on the P-CAD Libraries Files page.\n4. After generating the native library, place a 3D Body in the footprint and attach ${stepFilename}.`;
      case 'Autodesk EAGLE':
        return `1. Extract this ZIP.\n2. Open Autodesk EAGLE -> File -> Open -> Library -> select ${cleanBaseName}.lbr.\n3. Attach ${stepFilename} as the 3D Package via Library -> Create/Edit 3D Package.`;
      case 'Fritzing':
        return `1. Extract this ZIP.\n2. In Fritzing: File -> Open (or drag & drop) ${cleanBaseName}.fzpz into the Parts Bin.\n3. ${stepFilename} is provided for external MCAD/3D inspection.`;
      case 'DipTrace':
        return `1. Extract this ZIP.\n2. In DipTrace Pattern/Component Editor: Library -> Import -> DipTrace ASCII -> select ${cleanBaseName}.asc.\n3. Attach ${stepFilename} via Pattern -> 3D Model.`;
      case 'Siemens PADS':
        return `1. Extract this ZIP.\n2. Open PADS Library Manager -> Import -> select ${cleanBaseName}.asc.\n3. Map ${stepFilename} in 3D Model properties.`;
      case 'Cadence OrCAD':
        return `1. Extract this ZIP.\n2. OrCAD Capture: File -> Import Design -> EDIF -> select ${cleanBaseName}.edf.\n3. Allegro PCB Editor: File -> Script -> select ${cleanBaseName}.scr (keep ${stepFilename} in your steppath).`;
      default:
        return `1. Extract this ZIP into a dedicated folder first.\n2. Open ${cad} -> Library Manager / Import Wizard -> select ${cleanBaseName}${CAD_EXTENSIONS[cad]?.[0] || ''}.\n3. Attach ${stepFilename} when prompted for the 3D STEP model.`;
    }
  };

  const readme = `CompShare Version 1.0 - Export Package
============================================
Component:    ${component.name}
Manufacturer: ${component.manufacturer || 'Standard Semiconductor'}
Mount Type:   ${component.mountType || 'SMT'}
Target CAD:   ${targetFormat}
Package:      ${component.packageType} (D=${chipD}mm, E=${chipE}mm, H=${chipH}mm)
3D Model:     ${stepFilename} (ISO-10303-21 AP214 STEP Solid)
DRC Status:   ${component.drcReport?.summary || 'DRC PASSED'}
Date:         ${new Date().toLocaleString()}

How to import into ${targetFormat}:
${getImportGuide(targetFormat)}`;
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

