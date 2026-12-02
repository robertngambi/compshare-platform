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
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

async function generateWithResilience(options: {
  parts: any[];
  useSearch?: boolean;
  expectJson?: boolean;
}) {
  const { parts, useSearch = true, expectJson = true } = options;
  const contents = [{ role: 'user', parts }];

  const attempts: Array<{
    model: string;
    config: Record<string, any>;
    retries: number;
  }> = [];

  if (useSearch) {
    // Try Google Search grounding once on gemini-4-hydrogen; if search quota returns 429, fall through immediately to direct model inference
    attempts.push({
      model: 'gemini-4-hydrogen',
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
      retries: 0,
    });
  }

  attempts.push({
    model: 'gemini-4-hydrogen',
    config: {
      ...(expectJson ? { responseMimeType: 'application/json' } : {}),
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
    retries: 1,
  });

  attempts.push({
    model: 'gemini-3.1-flash-lite',
    config: {
      ...(expectJson ? { responseMimeType: 'application/json' } : {}),
    },
    retries: 1,
  });

  let lastError: any = null;

  for (const attempt of attempts) {
    const maxTries = 1 + attempt.retries;
    for (let i = 0; i < maxTries; i++) {
      try {
        const res = await ai.models.generateContent({
          model: attempt.model,
          contents,
          config: attempt.config,
        });
        if (res?.text) {
          return res;
        }
      } catch (err: any) {
        lastError = err;
        if (isRetryableGeminiError(err) && i < maxTries - 1) {
          await sleep(900 * (i + 1));
          continue;
        }
        break;
      }
    }
  }

  throw lastError || new Error('All Gemini scan attempts failed');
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
Analyze the attached PDF/image datasheet (including its mechanical drawings, package photos, and pin diagrams), extracted text snippet, part name hint, and search the web (via Google Search grounding) for official manufacturer datasheet specifications${findAllPackages ? ' and ALL ordering/package options manufactured for this chip' : ''}.

Input hints:
- Part Name Hint: ${partName || 'Unknown (read from attached datasheet)'}
- Datasheet File Name: ${datasheetName || 'N/A'}
- Mode: ${findAllPackages ? 'DISCOVER ALL AVAILABLE PACKAGES ON WEB/DATASHEET' : 'FULL DATASHEET & WEB COMPONENT EXTRACTION'}
${rawText ? `- Extracted Text Snippet:\n${String(rawText).slice(0, 12000)}` : ''}

CRITICAL RULES:
1. If an attached PDF/image datasheet is provided, READ the actual part number, manufacturer, category/sub-category, pinout table, package drawings, and product photos inside that document FIRST (even if the filename is generic like "datasheet.pdf").
2. Identify ALL real PCB packages this specific component is actually manufactured in via datasheet Ordering Information & web search (e.g., if ATtiny84 -> SOIC-14, DIP-14, TSSOP-14, QFN-20; if TPS63070 -> VQFN-15; if TPS6170 -> SOT-23-6, QFN-16; if NE555 -> DIP-8, SOIC-8, TSSOP-8; if Quectel M66 -> LCC-48; if STM32F103C8 -> LQFP-48, QFN-48, TFBGA-64). NEVER guess or default to "QFN-20" unless this specific chip actually has a 20-pin QFN package!
3. Extract the COMPLETE real pinout table for the primary package (every pin number, exact datasheet pin name, and electrical direction).
4. PHYSICAL 3D APPEARANCE & FORM FACTOR CLASSIFICATION (consult datasheet package photos & web images):
   - Set "formFactor": "module_shielded" ONLY if this component is an RF/IoT/cellular/Wi-Fi module consisting of a thin PCB substrate carrier with a metal EMI shield can on top (e.g. Quectel M66, MC60, EC25, SIM800, ESP-WROOM, castellated LCC modules).
   - Set "formFactor": "bga_cpu_x64" and "isCpuOrX64": true ONLY if the chip is a 64-bit / x64 / x86-64 CPU or desktop/server microprocessor physically built on a multi-layer substrate PCB with SMD caps & exposed CPU die.
   - Set "formFactor": "bga_bare_die" and "isCpuOrX64": false for ALL 32-bit MCUs/SoCs in BGA packages (e.g., STM32 TFBGA/UFBGA/WLBGA) and all compact black bare BGA/FBGA/WLBGA/CSP chips (no green carrier PCB).
   - Set "formFactor": "standard_ic" and "isCpuOrX64": false for ALL compact black molded epoxy IC packages (QFN, VQFN, MLF, QFP, PLCC, SOIC, SOT, TSSOP, DIP, PGA).
   - Provide a concise 1-sentence "appearance3d" describing the real physical look from the datasheet/web search (e.g., "Compact matte-black epoxy QFN-32 IC with bottom terminations and center thermal pad", "Compact black 32-bit BGA package with solder ball array", "Small multi-layer substrate PCB with x64 CPU die and decoupling caps", or "Thin module PCB with castellated pads and metal EMI shield can").
5. ASYMMETRIC / IRREGULAR PADS (e.g., TPS63070 VQFN-15):
   - Some VQFN/QFN power ICs have crazy/irregular pad layouts where certain high-current pads are much longer or wider than others.
   - If this chip has unequal/irregular pad lengths or shapes, set "hasIrregularPads": true on that package option, list pin numbers of elongated pads in "longPadNumbers", estimate safe DRC-checked "customPads" coordinates (centered at x=0,y=0 in mm with width, height in mm, keeping >=0.15mm gap between pads) if details/drawings allow, and provide a clear "irregularPadWarning" explaining any estimated dimensions.
6. For each package option in packageOptions, provide accurate datasheet mechanical dimensions in mm:
   - packageName: JEDEC/datasheet name (e.g., "VQFN-15", "LCC-48", "QFN-32", "SOIC-14", "BGA-64")
   - family: strictly one of "QFN" | "MLF" | "QFP" | "PLCC" | "BGA" | "BGA-ZIGZAG" | "PGA" | "SOIC" | "SOP" | "SOT" | "DIP" | "TSSOP" | "TO"
   - totalPins: integer
   - D: chip body width (mm), E: chip body length (mm), H: thickness (mm)
   - L: nominal pad/lead length (mm), b: nominal pad breadth (mm), e: pitch (mm; 0 if using breadthWidth)
   - breadthWidth: optional 1st-to-last pad center row span (mm)
   - C: opposing pad center span (mm), E2/W: thermal pad width/height (mm) if any
   - isActualChipDimensions: true if L/b represent underside chip terminal dimensions (QFN/MLF datasheet view), false if final PCB land pattern, leaded part, or module.
7. IPC PAD-TO-PIN SIZING CRITERIA: Keep DIP through-hole pads at 2.54mm pitch (Pin 1 rect + Pins 2..N oblong enlarged pads), SOIC/SOP/SOT pads enlarged relative to lead tips with safe DRC gaps, and QFN/MLF pads using exact lead breadth b + 65%/35% toe-heel rules. Always populate all real manufactured packages across QFN, QFP, BGA, DIP, SOP, SOIC, and SOT when found via datasheet or web search.

Return ONLY valid JSON (no markdown, no explanation) matching this exact schema:
{
  "partName": "string",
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
      "hasIrregularPads": false,
      "irregularPadWarning": null,
      "longPadNumbers": [],
      "customPads": null,
      "isActualChipDimensions": false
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
          .slice(0, 4)
      : [];

    if (parsed && Array.isArray(parsed.packageOptions) && parsed.packageOptions.length > 0) {
      return res.json({
        usedGemini: true,
        webSources,
        ...parsed,
      });
    }

    return res.json({
      usedGemini: false,
      error: 'AI model could not extract structured package options from this query or document.',
    });
  } catch (error: any) {
    const rawMsg = String(error?.message || '');
    const friendly =
      rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')
        ? 'Gemini API rate limit reached (429). Wait a moment or check your API key quota in Settings > Secrets.'
        : rawMsg || 'AI scan service temporarily unavailable.';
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
      error: error?.message || 'Extraction failed',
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
    res.status(503).json({ error: error?.message || 'Chat query failed' });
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
