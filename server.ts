import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '35mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function isRetryableGeminiError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  // Only retry transient 503/network errors; NEVER retry 429 RESOURCE_EXHAUSTED on the same endpoint
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

function parseGeminiErrorMessage(err: any): string {
  const raw = String(err?.message || err || '').trim();
  if (!raw) return 'AI scan service temporarily unavailable.';
  try {
    const start = raw.indexOf('{');
    if (start >= 0) {
      const parsed = JSON.parse(raw.slice(start));
      if (parsed?.error?.message) {
        return String(parsed.error.message);
      }
    }
  } catch {
    // keep raw
  }
  return raw;
}

async function generateWithResilience(options: {
  parts: any[];
  useSearch?: boolean;
  expectJson?: boolean;
}) {
  const { parts, useSearch = true, expectJson = true } = options;
  const hasBinaryAttachment = parts.some(p => Boolean(p?.inlineData));

  const withTimeout = <T,>(promise: Promise<T>, ms: number, modelName: string): Promise<T> =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Request timeout (${ms}ms) on ${modelName}`)), ms);
      promise.then(
        val => {
          clearTimeout(timer);
          resolve(val);
        },
        err => {
          clearTimeout(timer);
          reject(err);
        }
      );
    });

  const buildAttempts = (attemptParts: any[]) => {
    const contents = [{ role: 'user', parts: attemptParts }];
    const list: Array<{
      model: string;
      config: Record<string, any>;
      retries: number;
      contents: any[];
    }> = [];

    if (useSearch) {
      list.push({
        model: 'gemini-4-hydrogen',
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
        retries: 0,
        contents,
      });
    } else {
      list.push({
        model: 'gemini-4-hydrogen',
        config: {
          ...(expectJson ? { responseMimeType: 'application/json' } : {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
        retries: 0,
        contents,
      });
    }

    list.push({
      model: 'gemini-2.5-flash',
      config: {
        ...(useSearch ? { tools: [{ googleSearch: {} }] } : expectJson ? { responseMimeType: 'application/json' } : {}),
      },
      retries: 1,
      contents,
    });

    list.push({
      model: 'gemini-3.1-flash-lite',
      config: {
        ...(expectJson ? { responseMimeType: 'application/json' } : {}),
      },
      retries: 0,
      contents,
    });

    list.push({
      model: 'gemini-2.5-flash-lite',
      config: {
        ...(expectJson ? { responseMimeType: 'application/json' } : {}),
      },
      retries: 0,
      contents,
    });

    return list;
  };

  const runAttempts = async (attempts: ReturnType<typeof buildAttempts>) => {
    let lastErr: any = null;
    for (const attempt of attempts) {
      const maxTries = 1 + attempt.retries;
      for (let i = 0; i < maxTries; i++) {
        try {
          const res = await withTimeout(
            ai.models.generateContent({
              model: attempt.model,
              contents: attempt.contents,
              config: attempt.config,
            }),
            14000,
            attempt.model
          );
          if (res?.text) {
            return { res, error: null };
          }
        } catch (err: any) {
          lastErr = err;
          if (isRetryableGeminiError(err) && i < maxTries - 1) {
            const jitter = Math.floor(Math.random() * 250);
            await sleep(450 * (i + 1) + jitter);
            continue;
          }
          break;
        }
      }
    }
    return { res: null, error: lastErr };
  };

  const primary = await runAttempts(buildAttempts(parts));
  if (primary.res) return primary.res;

  // If a large inline PDF triggered 503/timeout across primary models, fall back to text + Google Search prompt
  if (hasBinaryAttachment) {
    const textOnlyParts = parts.filter(p => !p?.inlineData);
    if (textOnlyParts.length > 0) {
      const textAttempts = [
        {
          model: 'gemini-2.5-flash',
          config: useSearch
            ? { tools: [{ googleSearch: {} }] }
            : expectJson
            ? { responseMimeType: 'application/json' }
            : {},
          retries: 0,
          contents: [{ role: 'user', parts: textOnlyParts }],
        },
        {
          model: 'gemini-2.5-flash-lite',
          config: {
            ...(expectJson ? { responseMimeType: 'application/json' } : {}),
          },
          retries: 0,
          contents: [{ role: 'user', parts: textOnlyParts }],
        },
      ];
      const secondary = await runAttempts(textAttempts);
      if (secondary.res) return secondary.res;
    }
  }

  throw primary.error || new Error('All Gemini scan attempts failed');
}

function parseJsonResponse(raw: string | undefined): any | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const startIdx = candidate.indexOf('{');
    const endIdx = candidate.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      try {
        return JSON.parse(candidate.slice(startIdx, endIdx + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

// API endpoint for scanning uploaded datasheets + web knowledge for component creation
app.post('/api/gemini/scan-component', async (req, res) => {
  try {
    const { partName, datasheetName, rawText, fileBase64, mimeType, findAllPackages } = req.body || {};

    if (!process.env.GEMINI_API_KEY) {
      return res.json({
        usedGemini: false,
        error: 'GEMINI_API_KEY is not configured on the server (check Settings > Secrets).',
      });
    }

    const prompt = `You are a senior EDA component librarian and electronics engineer.
Analyze the attached PDF/image datasheet (including its mechanical drawings, package photos, title block, features, electrical tables, and pin diagrams), extracted text snippet, part name hint, and search the web (via Google Search grounding) for official manufacturer datasheet specifications${findAllPackages ? ' and ALL ordering/package options manufactured for this chip' : ''}.

Input hints:
- Part Name Hint: ${partName || 'Unknown — MUST extract or predict from attached document / text contents'}
- Datasheet File Name: ${datasheetName || 'N/A'}
- Mode: ${findAllPackages ? 'DISCOVER ALL AVAILABLE PACKAGES ON WEB/DATASHEET' : 'FULL DATASHEET & WEB COMPONENT EXTRACTION'}
${rawText ? `- Extracted Text Snippet:\n${String(rawText).slice(0, 12000)}` : ''}

CRITICAL RULES:
1. FILENAME-AGNOSTIC EXTRACTION & PREDICTION: Many uploaded datasheets have generic, numeric, or non-engineering filenames (such as "document.pdf", "download(1).pdf", "scan002.pdf", "datasheet.pdf", "file_123.pdf", "untitled.pdf", "img.png") or miss a clear part header. NEVER output a generic filename as "partName"! ALWAYS scan the attached PDF/image and extracted text FIRST to find the real semiconductor part number (from page 1 title, top header, ordering information table, or schematic block). If the document contains NO explicit commercial part number anywhere inside, **predict and synthesize a concise, authentic engineering component name** from the internal electrical function, architecture, ratings, and package (e.g., "SYNC-BUCK-5V-3A-QFN16", "DUAL-OPAMP-SOIC8", "N-CH-MOSFET-30V", "LDO-3V3-SOT23", "8BIT-MCU-DIP14"). Set "nameSource": "datasheet_text" if read from inside the document or "predicted_from_context" if synthesized from internal engineering context.
2. Identify ALL real PCB packages this specific component is actually manufactured in via datasheet Ordering Information & web search (e.g., if ATtiny84 -> SOIC-14, DIP-14, TSSOP-14, QFN-20; if TPS63070 -> VQFN-15; if TPS6170 -> SOT-23-6, QFN-16; if NE555 -> DIP-8, SOIC-8, TSSOP-8; if Quectel M66 -> LCC-48; if STM32F103C8 -> LQFP-48, QFN-48, TFBGA-64). NEVER guess or default to "QFN-20" unless this specific chip actually has a 20-pin QFN package!
3. Extract the COMPLETE real pinout table for the primary package (every pin number, exact datasheet pin name, and electrical direction). When datasheets show a QFP/IC schematic-symbol-like block diagram with pin numbers outside and pin names inside along top/bottom/left/right edges, read every side carefully and preserve exact pin numbers, names, and side orientation in "pins".
4. PHYSICAL 3D APPEARANCE & FORM FACTOR CLASSIFICATION (consult datasheet package photos & web images):
   - Set "formFactor": "module_shielded" ONLY if this component is an RF/IoT/cellular/Wi-Fi module consisting of a thin PCB substrate carrier with a metal EMI shield can on top (e.g. Quectel M66, MC60, EC25, SIM800, ESP-WROOM, castellated LCC modules).
   - Set "formFactor": "bga_cpu_x64" and "isCpuOrX64": true ONLY if the chip is a 64-bit / x64 / x86-64 CPU or desktop/server microprocessor physically built on a multi-layer substrate PCB with SMD caps & exposed CPU die.
   - Set "formFactor": "bga_bare_die" and "isCpuOrX64": false for ALL 32-bit MCUs/SoCs in BGA packages (e.g., STM32 TFBGA/UFBGA/WLBGA) and all compact black bare BGA/FBGA/WLBGA/CSP chips (no green carrier PCB).
   - Set "formFactor": "standard_ic" and "isCpuOrX64": false for ALL compact black molded epoxy IC packages (QFN, VQFN, MLF, QFP, PLCC, SOIC, SOT, TSSOP, DIP, PGA).
   - Provide a concise 1-sentence "appearance3d" describing the real physical look from the datasheet/web search (e.g., "Compact matte-black epoxy QFN-32 IC with bottom terminations and center thermal pad", "Compact black 32-bit BGA package with solder ball array", "Small multi-layer substrate PCB with x64 CPU die and decoupling caps", or "Thin module PCB with castellated pads and metal EMI shield can").
5. ASYMMETRIC / IRREGULAR PADS, DUAL-ROW STAGGERED PADS (DR-QFN), & DEPOPULATED BGA BALL MAPS:
   - Asymmetric pads (e.g., TPS63070 VQFN-15): Some QFN/VQFN power ICs have longer/wider high-current pads than signal pins. Set "hasIrregularPads": true, list pin numbers in "longPadNumbers", and provide DRC-safe "customPads" centered at x=0,y=0 in mm.
   - Dual-Row Staggered Quad Packages (e.g., DR-QFN-64, DR-QFN-108, dual-row QFN): When an inner row of pads sits directly aligned in the gaps between outer-row pads on the same side(s), set "hasDualRow": true, "dualRowSides": ["left","bottom","right","top"] (or only sides that have inner rows), "innerRowOffsetMm" (center-to-center distance eR between outer and inner rows, mm), "innerRowPitchMm" (inner row pitch eT if different from e), "innerRowPadLenMm" (L1, mm), and "innerRowPadBreadthMm" (b1, mm).
   - Depopulated BGA / PGA Packages & Spreadsheet Lattice Tables: Inspect both the BGA ball-map drawing and spreadsheet-style pinout lattice tables (where column numbers 1,2,3... appear across the top and row letters A,B,C... appear down the left side). Any omitted ball or blank/empty/depopulated cell marked with '+', 'x', 'X', '-', or left empty without a signal/ball name means NO ball exists there! Set "bgaRows": <integer>, "bgaCols": <integer>, list EVERY missing/empty ball coordinate in "bgaExcludedBalls" (e.g. ["A1","D4","D5","E4","E5"]), and populate "pins" using exact alphanumeric ball coordinates ("A1", "A2", ...) ONLY for populated balls so both the schematic symbol and footprint omit missing balls accurately!
6. For each package option in packageOptions, provide accurate datasheet mechanical dimensions in mm:
   - packageName: JEDEC/datasheet name (e.g., "VQFN-15", "DR-QFN-108", "LCC-48", "QFN-32", "SOIC-14", "BGA-64")
   - family: strictly one of "QFN" | "MLF" | "QFP" | "PLCC" | "BGA" | "BGA-ZIGZAG" | "PGA" | "SOIC" | "SOP" | "SOT" | "DIP" | "TSSOP" | "TO"
   - totalPins: integer (actual populated pin/ball count)
   - D: chip body width (mm), E: chip body length (mm), H: thickness (mm)
   - L: nominal pad/lead length (mm), b: nominal pad breadth (mm), e: pitch (mm; 0 if using breadthWidth)
   - breadthWidth: optional 1st-to-last pad center row span (mm)
   - C: opposing pad center span (mm), E2/W: thermal pad width/height (mm) if any
   - isActualChipDimensions: true if L/b represent underside chip terminal dimensions (QFN/MLF datasheet view), false if final PCB land pattern, leaded part, or module.
7. IPC PAD-TO-PIN SIZING CRITERIA: Keep DIP through-hole pads at 2.54mm pitch (Pin 1 rect + Pins 2..N oblong enlarged pads), SOIC/SOP/SOT pads enlarged relative to lead tips with safe DRC gaps, and QFN/MLF pads using exact lead breadth b + 65%/35% toe-heel rules (plus center E2/W GND thermal pad). Standard QFP/LQFP/TQFP packages look similar to QFN perimeter pads except they have outer gull-wing pins/pads (C > D), small 45-degree chamfers at all 4 body corners, and NO centered GND thermal pad ("E2": null, "W": null) unless explicitly an exposed-pad (-EP) package. Always populate all real manufactured packages across QFN, DR-QFN, QFP, BGA, DIP, SOP, SOIC, and SOT when found via datasheet or web search.
8. MULTI-COMPONENT DATASHEETS: Many manufacturer datasheets cover MULTIPLE distinct components or part numbers in one document (e.g. "LM358 / LM358A / LM258 / LM2904", "ATmega48PA / ATmega88PA / ATmega168PA / ATmega328P", "74HC595 / 74HCT595", "TPS63070 / TPS630701", "STM32F103C8 / STM32F103CB"). When multiple components appear in the datasheet or Ordering Information table, populate "discoveredComponents" with EVERY distinct component (each with its own partName, description, voltageRange, maxCurrent, operatingTemp, pins, and packageOptions). The top-level fields should represent the primary/first component.

Return ONLY valid JSON (no markdown, no explanation) matching this exact schema:
{
  "partName": "string (extracted real part number OR predicted engineering component name — NEVER a generic filename)",
  "nameSource": "datasheet_text" | "predicted_from_context" | "part_hint",
  "predictedNameReason": "string or null (brief note explaining how the component name was extracted or predicted from the document contents)",
  "manufacturer": "string (required real manufacturer name)",
  "category": "string (e.g. Microcontroller, Power Management (PMIC), RF & Wireless Module, Processor / CPU, Analog IC)",
  "subCategory": "string (e.g. Synchronous Buck-Boost Converter, GSM/GPRS Cellular Module, x64 Multi-Core CPU, 8-Bit AVR MCU)",
  "formFactor": "standard_ic" | "module_shielded" | "bga_bare_die" | "bga_cpu_x64",
  "isCpuOrX64": false,
  "appearance3d": "string (real 3D physical appearance from datasheet/web images)",
  "mountType": "SMT" | "Through-Hole" | "BGA",
  "description": "string (technical summary with supply voltage and features)",
  "applicationNotes": "string (applications, decoupling & layout notes)",
  "voltageRange": "string",
  "maxCurrent": "string",
  "operatingTemp": "string",
  "datasheetUrl": "string or null (direct official manufacturer PDF or product datasheet URL found via Google Search, if available)",
  "pins": [
    { "number": "1 or A1", "name": "VCC", "type": "power" | "input" | "output" | "bidirectional" | "passive", "side": "left" | "right" | "top" | "bottom" }
  ],
  "packageOptions": [
    {
      "packageName": "string",
      "family": "QFN" | "MLF" | "QFP" | "PLCC" | "BGA" | "BGA-ZIGZAG" | "PGA" | "SOIC" | "SOP" | "SOT" | "DIP" | "TSSOP" | "TO",
      "totalPins": 14,
      "D": 3.9,
      "E": 8.65,
      "H": 1.5,
      "L": 1.55,
      "b": 0.6,
      "e": 1.27,
      "breadthWidth": null,
      "C": 5.4,
      "E2": null,
      "W": null,
      "hasDualRow": false,
      "dualRowSides": null,
      "innerRowOffsetMm": null,
      "innerRowPitchMm": null,
      "innerRowPadLenMm": null,
      "innerRowPadBreadthMm": null,
      "bgaRows": null,
      "bgaCols": null,
      "bgaExcludedBalls": null,
      "hasIrregularPads": false,
      "irregularPadWarning": null,
      "longPadNumbers": [],
      "customPads": null,
      "isActualChipDimensions": false
    }
  ],
  "discoveredComponents": [
    {
      "partName": "string",
      "subCategory": "string",
      "description": "string",
      "voltageRange": "string",
      "maxCurrent": "string",
      "operatingTemp": "string",
      "pins": [],
      "packageOptions": []
    }
  ]
}`;

    const parts: any[] = [];
    if (fileBase64 && mimeType && (mimeType === 'application/pdf' || mimeType.startsWith('image/'))) {
      parts.push({
        inlineData: {
          mimeType,
          data: fileBase64,
        },
      });
    }
    parts.push({ text: prompt });

    const response = await generateWithResilience({
      parts,
      useSearch: true,
      expectJson: true,
    });

    const parsed = parseJsonResponse(response?.text);
    const groundingChunks = (response as any)?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const webSources = Array.isArray(groundingChunks)
      ? groundingChunks
          .map((c: any) => c?.web)
          .filter((w: any) => w && (w.title || w.uri))
          .slice(0, 6)
      : [];

    const groundedPdfOrDoc = webSources.find(
      (w: any) => typeof w?.uri === 'string' && (/\.pdf($|\?)/i.test(w.uri) || /datasheet/i.test(`${w.title || ''} ${w.uri}`))
    )?.uri || webSources[0]?.uri;

    if (parsed && Array.isArray(parsed.packageOptions) && parsed.packageOptions.length > 0) {
      const resolvedDatasheetUrl =
        typeof parsed.datasheetUrl === 'string' && /^https?:\/\//i.test(parsed.datasheetUrl.trim())
          ? parsed.datasheetUrl.trim()
          : groundedPdfOrDoc || undefined;
      return res.json({
        usedGemini: true,
        webSources,
        ...parsed,
        datasheetUrl: resolvedDatasheetUrl,
      });
    }

    return res.json({
      usedGemini: false,
      error: 'AI model could not extract structured package options from this query or document.',
    });
  } catch (error: any) {
    const cleanMsg = parseGeminiErrorMessage(error);
    const friendly =
      cleanMsg.includes('429') || cleanMsg.includes('RESOURCE_EXHAUSTED')
        ? 'Gemini API rate limit reached (429). Wait a moment or check your API key quota in Settings > Secrets.'
        : cleanMsg || 'AI scan service temporarily unavailable.';
    return res.json({
      usedGemini: false,
      error: friendly,
    });
  }
});

// API endpoint for datasheet specifications extraction
app.post('/api/gemini/extract-datasheet', async (req, res) => {
  try {
    const { componentName, packageType, sourceSoftware, datasheetName, rawText, fileBase64, mimeType } =
      req.body || {};

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        usedGemini: false,
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const prompt = `You are an expert electronics engineer and EDA component librarian.
Analyze the attached PDF/image datasheet (if provided), component name, and search manufacturer specs on the web to extract accurate engineering parameters:
Component Name: ${componentName}
Package: ${packageType}
Source EDA Format: ${sourceSoftware}
Datasheet File: ${datasheetName || 'Standard manufacturer datasheet'}
${rawText ? `Excerpt:\n${String(rawText).slice(0, 6000)}` : ''}

Return ONLY valid JSON with strictly these keys (real values from datasheet/manufacturer specs, never generic placeholders):
{
  "description": "2-3 comprehensive sentences describing the component's exact function, electrical architecture, and core features",
  "applicationNotes": "2-3 sentences explaining typical circuit applications, recommended external passives/bypass capacitors, and layout design guidelines",
  "packageType": "actual package name(s) for this part",
  "manufacturer": "string (required real manufacturer name)",
  "category": "string (e.g. Power Management (PMIC), Microcontroller, RF & Wireless Module, Processor / CPU, Analog IC)",
  "subCategory": "string (specific sub-category e.g. Buck-Boost Converter, GSM/GPRS Module, x64 CPU, Bare-Die BGA SoC)",
  "formFactor": "standard_ic" | "module_shielded" | "bga_bare_die" | "bga_cpu_x64",
  "isCpuOrX64": false,
  "voltageRange": "exact operating supply voltage range from datasheet",
  "maxCurrent": "exact current/power rating from datasheet",
  "operatingTemp": "exact operating temperature range from datasheet"
}`;

    const parts: any[] = [];
    if (fileBase64 && mimeType && (mimeType === 'application/pdf' || mimeType.startsWith('image/'))) {
      parts.push({
        inlineData: {
          mimeType,
          data: fileBase64,
        },
      });
    }
    parts.push({ text: prompt });

    const response = await generateWithResilience({
      parts,
      useSearch: false,
      expectJson: true,
    });

    const parsed = parseJsonResponse(response?.text);
    if (parsed && parsed.description) {
      return res.json({ usedGemini: true, ...parsed });
    }

    return res.status(502).json({
      usedGemini: false,
      error: 'Could not parse structured datasheet specifications.',
    });
  } catch (error: any) {
    return res.status(503).json({
      usedGemini: false,
      error: parseGeminiErrorMessage(error) || 'Extraction failed',
    });
  }
});

// API endpoint for interactive technical datasheet chat bot
app.post('/api/gemini/chat-datasheet', async (req, res) => {
  try {
    const { question, componentName, packageType, datasheetName } = req.body || {};

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    }

    const prompt = `You are the CompShare EDA Assistant. You are answering an engineer's technical question about the component "${componentName}" (${packageType}) based on its datasheet "${datasheetName}" and manufacturer specifications.
Question: "${question}"

Provide a concise, direct, accurate engineering answer in 2-3 sentences referencing real electrical ratings, pinout, or layout where applicable.`;

    const response = await generateWithResilience({
      parts: [{ text: prompt }],
      useSearch: false,
      expectJson: false,
    });

    if (response && response.text) {
      return res.json({ answer: response.text.trim() });
    }

    return res.status(502).json({ error: 'Empty response from AI assistant.' });
  } catch (error: any) {
    res.status(503).json({ error: parseGeminiErrorMessage(error) || 'Chat query failed' });
  }
});

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
