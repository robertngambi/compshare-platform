import { ChipFormFactor, ElectronicComponent } from '../types';

export interface ComponentTaxonomy {
  manufacturer: string;
  category: string;
  subCategory: string;
  formFactor: ChipFormFactor;
  isCpuOrX64: boolean;
}

/**
 * Determine whether a component was created by the CompShare software builder (AI Bot or Manual)
 * rather than imported/converted from an external CAD library file.
 */
export function isComponentCreatedBySoftware(component: Pick<ElectronicComponent, 'origin' | 'createdBySoftware'>): boolean {
  if (component.createdBySoftware) return true;
  const origin = (component.origin || '').toLowerCase();
  return (
    origin.includes('compshare ai datasheet builder') ||
    origin.includes('compshare manual component builder') ||
    origin.includes('compshare parametric builder') ||
    origin.includes('manual builder') ||
    origin.includes('ai datasheet builder')
  );
}

/**
 * Determine physical 3D form factor:
 * - 'module_shielded': thin PCB carrier + top metal RF/EMI shield can (e.g., Quectel M66, SIM800, ESP-WROOM)
 * - 'bga_cpu_x64': BGA CPU / x64 / x86-64 processor chip
 * - 'bga_bare_die': bare silicon chip on BGA substrate (most BGAs are bare chips, NOT modules with PCB+shield)
 * - 'standard_ic': standard epoxy/ceramic IC package
 */
export function detectFormFactorFromContext(ctx: {
  name?: string;
  packageType?: string;
  manufacturer?: string;
  description?: string;
  applicationNotes?: string;
  rawText?: string;
  explicitFormFactor?: ChipFormFactor;
  isCpuOrX64Hint?: boolean;
}): { formFactor: ChipFormFactor; isCpuOrX64: boolean } {
  const pkg = (ctx.packageType || '').toUpperCase();
  const text = `${ctx.name || ''} ${ctx.packageType || ''} ${ctx.manufacturer || ''} ${ctx.description || ''} ${ctx.applicationNotes || ''} ${ctx.rawText || ''}`.toUpperCase();

  const isExplicit32BitOrMcu =
    /\b(32-?BIT|16-?BIT|8-?BIT|CORTEX-?M\d*|ARM7|STM32|STM8|ATTINY|ATTYNE|ATMEGA|SAMD|RP2040|ESP32|ESP8266|NRF5[1234]|PIC1\d|PIC24|PIC32|MSP430|RISC-V 32)\b/i.test(
      text
    ) && !/\b(X64|X86-64|X86_64|AMD64|64-?BIT CPU|64-?BIT PROCESSOR|CORE\s*I[3579]|XEON|RYZEN|EPYC|THREADRIPPER)\b/i.test(text);

  const isCpuOrX64 = Boolean(
    !isExplicit32BitOrMcu &&
      (ctx.isCpuOrX64Hint ||
        /\b(X64|X86-64|X86_64|AMD64|64-?BIT\s+(?:CPU|PROCESSOR|MICROPROCESSOR)|CORE\s*I[3579]|XEON|RYZEN|EPYC|THREADRIPPER|PENTIUM|CELERON|ATHLON|DESKTOP\s+CPU|SERVER\s+CPU)\b/i.test(
          text
        ))
  );

  const isShieldedModule = Boolean(
    ctx.explicitFormFactor === 'module_shielded' ||
      /\b(QUECTEL|M66|M95|MC60|EC25|EC20|EG91|BG95|BG96|BC66|BC95|UC20|SIM800|SIM900|SIM7000|SIM7600|ESP-?WROOM|ESP32-WROOM|ESP32-S3-WROOM|ESP-?12[EF]?|HC-?05|HC-?06|RN4870|UBLOX|U-BLOX|SARA-|LARA-|NINA-B|NRF52.*MODULE|WIFI MODULE|WI-FI MODULE|CELLULAR MODULE|GSM MODULE|GPRS MODULE|GNSS MODULE|LTE MODULE|RF MODULE|TRANSCEIVER MODULE)\b/i.test(
        text
      ) ||
      (/\b(METAL SHIELD|EMI SHIELD|RF SHIELD|CASTELLATED|THIN PCB)\b/i.test(text) && !pkg.includes('BGA'))
  );

  if (isShieldedModule && !pkg.includes('BGA')) {
    return { formFactor: 'module_shielded', isCpuOrX64: false };
  }

  const isBgaPkg = /\b(WLBGA|TFBGA|LFBGA|FCBGA|FBGA|DSBGA|PBGA|VFBGA|UFBGA|BGA)\b/i.test(pkg);
  if ((ctx.explicitFormFactor === 'bga_cpu_x64' && !isExplicit32BitOrMcu) || (isBgaPkg && isCpuOrX64)) {
    return { formFactor: 'bga_cpu_x64', isCpuOrX64: true };
  }
  if (ctx.explicitFormFactor === 'bga_bare_die' || isBgaPkg) {
    return { formFactor: 'bga_bare_die', isCpuOrX64: false };
  }
  if (ctx.explicitFormFactor === 'module_shielded') {
    return { formFactor: 'module_shielded', isCpuOrX64: false };
  }
  if (isCpuOrX64) {
    return { formFactor: 'bga_cpu_x64', isCpuOrX64: true };
  }

  return { formFactor: 'standard_ic', isCpuOrX64: false };
}

/**
 * Infer clean Manufacturer, Category, Sub-Category, and Form Factor for ANY component
 * (Imported, Converted, or Created) so Component Details always show complete taxonomy.
 */
export function resolveComponentTaxonomy(
  component: Partial<ElectronicComponent> & { name: string; packageType?: string }
): ComponentTaxonomy {
  const nameUpper = (component.name || '').toUpperCase();
  const pkgUpper = (component.packageType || '').toUpperCase();
  const text = `${nameUpper} ${pkgUpper} ${component.manufacturer || ''} ${component.description || ''} ${component.applicationNotes || ''}`.toUpperCase();

  const { formFactor, isCpuOrX64 } = detectFormFactorFromContext({
    name: component.name,
    packageType: component.packageType,
    manufacturer: component.manufacturer,
    description: component.description,
    applicationNotes: component.applicationNotes,
    explicitFormFactor: component.formFactor || component.packageSpec?.formFactor,
    isCpuOrX64Hint: component.isCpuOrX64,
  });

  // 1. Manufacturer resolution
  let manufacturer = (component.manufacturer || '').trim();
  if (!manufacturer || /^(UNKNOWN|STANDARD SEMI|CUSTOM \/ DATASHEET SPEC|MANUFACTURER)$/i.test(manufacturer)) {
    if (/QUECTEL|\bM66\b|\bM95\b|\bMC60\b|\bEC25\b|\bBG95\b|\bBC66\b/i.test(text)) {
      manufacturer = 'Quectel Wireless Solutions';
    } else if (/SIMCOM|SIM800|SIM7000|SIM7600/i.test(text)) {
      manufacturer = 'SIMCom Wireless Solutions';
    } else if (/ESPRESSIF|ESP32|ESP8266|WROOM/i.test(text)) {
      manufacturer = 'Espressif Systems';
    } else if (/TPS\d|LM358|LM324|NE555|SN74|ADS11|DRV8|INA2|BQ2|TLC555|TEXAS INSTRUMENTS/i.test(text)) {
      manufacturer = 'Texas Instruments';
    } else if (/ATTINY|ATTYNE|ATMEGA|SAMD|PIC\d|MCP\d|MICROCHIP|ATMEL/i.test(text)) {
      manufacturer = 'Microchip Technology';
    } else if (/STM32|STM8|LM78|L298|STMICRO/i.test(text)) {
      manufacturer = 'STMicroelectronics';
    } else if (/ESP8205|FS8205|DW01/i.test(text)) {
      manufacturer = 'Fortune Semiconductor';
    } else if (/MAX\d|AD\d|ADXL|LT\d|LTC\d|ANALOG DEVICES|MAXIM/i.test(text)) {
      manufacturer = 'Analog Devices / Maxim';
    } else if (/NRF5|NORDIC/i.test(text)) {
      manufacturer = 'Nordic Semiconductor';
    } else if (/MPU-?6050|ICM-?20|TDK|INVENSENSE/i.test(text)) {
      manufacturer = 'TDK InvenSense';
    } else if (/RYZEN|EPYC|ATHLON|AMD/i.test(text)) {
      manufacturer = 'AMD (Advanced Micro Devices)';
    } else if (/CORE\s*I|XEON|PENTIUM|CELERON|INTEL/i.test(text)) {
      manufacturer = 'Intel Corporation';
    } else if (/BROADCOM|BCM\d/i.test(text)) {
      manufacturer = 'Broadcom Inc.';
    } else if (/QUALCOMM|SNAPDRAGON|QCA\d/i.test(text)) {
      manufacturer = 'Qualcomm Technologies';
    } else if (/NXP|LPC\d|IMX\d/i.test(text)) {
      manufacturer = 'NXP Semiconductors';
    } else if (/INFINEON|IRFZ|IRFP|IRLR|IRF3|IRL\d/i.test(text)) {
      manufacturer = 'Infineon Technologies';
    } else if (/VISHAY|1N4148|SS14|SMA|SOD-?123/i.test(text)) {
      manufacturer = 'Vishay Semiconductors';
    } else if (/ONSEMI|2N3904|2N3906|2N2222|2N7002|BD139|TIP/i.test(text)) {
      manufacturer = 'onsemi';
    } else if (/MURATA|TDK|WURTH|BOURNS|YAGEO|NICHICON|PANASONIC/i.test(text)) {
      if (/MURATA/i.test(text)) manufacturer = 'Murata Electronics';
      else if (/BOURNS/i.test(text)) manufacturer = 'Bourns Inc.';
      else if (/WURTH/i.test(text)) manufacturer = 'Wurth Elektronik';
      else if (/NICHICON/i.test(text)) manufacturer = 'Nichicon Corporation';
      else if (/PANASONIC/i.test(text)) manufacturer = 'Panasonic Electronic Components';
      else manufacturer = 'Yageo Corporation';
    } else if (/KINGBRIGHT|LITEON|OSRAM|CREE/i.test(text)) {
      manufacturer = 'Kingbright Optoelectronics';
    } else if (/AMS1117|LD1117/i.test(text)) {
      manufacturer = 'Advanced Monolithic Systems';
    } else {
      manufacturer = manufacturer || 'Standard Semiconductor';
    }
  }

  // 2. Category & Sub-Category resolution
  let category = (component.category || '').trim();
  let subCategory = (component.subCategory || '').trim();

  if (!category || !subCategory) {
    if (formFactor === 'module_shielded') {
      category = category || 'RF & Wireless Module';
      if (/M66|M95|MC60|SIM800|SIM900|GSM|GPRS/i.test(text)) {
        subCategory = subCategory || 'GSM / GPRS Cellular Module (Shielded PCB)';
      } else if (/EC25|BG95|BC66|SIM7000|LTE|NB-?IOT|4G|5G/i.test(text)) {
        subCategory = subCategory || 'LTE / IoT Cellular Module (Shielded PCB)';
      } else if (/ESP|WIFI|WI-FI|BLE|BLUETOOTH/i.test(text)) {
        subCategory = subCategory || 'Wi-Fi / BLE SoC Module (Shielded PCB)';
      } else {
        subCategory = subCategory || 'Shielded RF Transceiver Module';
      }
    } else if (isCpuOrX64 || formFactor === 'bga_cpu_x64') {
      category = category || 'Processor / CPU';
      subCategory = subCategory || (/X64|X86-64|AMD64|RYZEN|CORE|XEON|EPYC/i.test(text) ? 'x64 Multi-Core Microprocessor (BGA)' : 'Bare-Die Application Processor (BGA)');
    } else if (/TPS63070|BUCK-?BOOST/i.test(text)) {
      category = category || 'Power Management (PMIC)';
      subCategory = subCategory || 'Synchronous Buck-Boost DC-DC Converter';
    } else if (/TPS6170|BOOST|STEP-?UP/i.test(text)) {
      category = category || 'Power Management (PMIC)';
      subCategory = subCategory || 'Synchronous Step-Up (Boost) DC-DC Converter';
    } else if (/LM78\d{2}|AMS1117|LD1117|LDO|LINEAR REGULATOR|VOLTAGE REGULATOR/i.test(text)) {
      category = category || 'Power Management (PMIC)';
      subCategory = subCategory || 'Linear Voltage Regulator (LDO)';
    } else if (/8205|MOSFET|IRFZ|IRFP|IRLR|IRF3|2N700|SI230/i.test(text)) {
      category = category || 'Discrete Power Semiconductor';
      subCategory = subCategory || (/TO-252|TO-263|DPAK|D2PAK|SOT-23/i.test(pkgUpper) ? 'SMD Power MOSFET' : 'Through-Hole Power MOSFET');
    } else if (/2N3904|2N3906|2N2222|BC547|BD139|BD140|TIP|BJT|TRANSISTOR/i.test(text) || pkgUpper === 'TO-92' || pkgUpper === 'TO-126') {
      category = category || 'Discrete Semiconductor';
      subCategory = subCategory || 'Bipolar Junction Transistor (BJT)';
    } else if (/LED[-_]|OPTO|KINGBRIGHT|RED LED|GREEN LED|BLUE LED/i.test(text)) {
      category = category || 'Optoelectronics';
      subCategory = subCategory || 'Surface-Mount Chip LED';
    } else if (/1N4148|SS14|SCHOTTKY|RECTIFIER|DIODE|SOD-?123|\bSMA\b/i.test(text)) {
      category = category || 'Diodes & Rectifiers';
      subCategory = subCategory || (/SS14|SCHOTTKY|\bSMA\b/i.test(text) ? 'Surface-Mount Schottky Rectifier' : 'Fast Switching SMD Diode');
    } else if (/^IND[-_]|INDUCTOR|UH\b|NH\b/i.test(text)) {
      category = category || 'Passive Components';
      subCategory = subCategory || 'Multilayer SMD Chip Inductor';
    } else if (/CAP-ELEC|ELECTROLYTIC|CAP-POL|2200UF|470UF|100UF/i.test(text)) {
      category = category || 'Passive Components';
      subCategory = subCategory || 'Polarized Radial Electrolytic Capacitor (THT)';
    } else if (/CAP-DISK|DISK.*CAP|104\b/i.test(text)) {
      category = category || 'Passive Components';
      subCategory = subCategory || 'Through-Hole Ceramic Disk Capacitor';
    } else if (/MAX2633|LNA|LOW-NOISE|AMPLIFIER.*RF|RF AMPLIFIER/i.test(text)) {
      category = category || 'RF & Microwave IC';
      subCategory = subCategory || 'Low-Noise Amplifier (LNA)';
    } else if (/NE555|LM555|TLC555|TIMER|OSCILLATOR/i.test(text)) {
      category = category || 'Clock & Timing IC';
      subCategory = subCategory || 'Precision RC Timer / Oscillator';
    } else if (/LM358|LM324|TL07|OP-?AMP|OPERATIONAL AMPLIFIER/i.test(text)) {
      category = category || 'Analog & Linear IC';
      subCategory = subCategory || 'Operational Amplifier (Op-Amp)';
    } else if (/ADS11|ADC|DAC/i.test(text)) {
      category = category || 'Data Converter IC';
      subCategory = subCategory || 'Precision Delta-Sigma ADC';
    } else if (/MPU-?6050|BNO|BMP|BME|SENSOR|GYRO|ACCELEROMETER/i.test(text)) {
      category = category || 'Sensors & MEMS';
      subCategory = subCategory || '6-Axis IMU / Motion Sensor';
    } else if (/74HC|SN74|SHIFT REGISTER|LOGIC|GATE/i.test(text)) {
      category = category || 'Digital Logic IC';
      subCategory = subCategory || 'CMOS Shift Register / Logic';
    } else if (/ATTINY|ATTYNE|ATMEGA|STM32|PIC\d|ESP32|ESP8266|NRF5|RP2040|MCU|MICROCONTROLLER/i.test(text)) {
      category = category || 'Embedded Microcontroller (MCU)';
      if (/ATTINY|ATTYNE|ATMEGA/i.test(text)) {
        subCategory = subCategory || '8-Bit AVR RISC Microcontroller';
      } else if (/STM32/i.test(text)) {
        subCategory = subCategory || '32-Bit ARM Cortex-M Microcontroller';
      } else if (/ESP32|ESP8266|NRF/i.test(text)) {
        subCategory = subCategory || 'Wireless SoC Microcontroller';
      } else {
        subCategory = subCategory || 'Embedded MCU';
      }
    } else if (/CAP-|CERAMIC.*CAP|100NF|10UF|1UF|MLCC/i.test(text) || /^CAP[_-]/.test(pkgUpper)) {
      category = category || 'Passive Components';
      subCategory = subCategory || 'Multilayer Ceramic Capacitor (MLCC SMD)';
    } else if (/RES-|RESISTOR|10K|4\.7K|1K|100R/i.test(text) || /^RES[_-]/.test(pkgUpper)) {
      category = category || 'Passive Components';
      subCategory = subCategory || 'Thick-Film Chip Resistor (SMD)';
    } else if (/XTAL|CRYSTAL|3225|5032|MHZ/i.test(text) && (pkgUpper.includes('XTAL') || /3225|5032|HC49/.test(pkgUpper))) {
      category = category || 'Crystals & Oscillators';
      subCategory = subCategory || 'SMD Quartz Crystal Resonator';
    } else if (pkgUpper.startsWith('SIL-') || /SHROUDED.*SIL|HEADER/i.test(text)) {
      category = category || 'Connectors & Headers';
      subCategory = subCategory || 'THT Shrouded Female SIL Header (2.54mm)';
    } else if (formFactor === 'bga_bare_die') {
      category = category || 'Integrated Circuit (BGA Bare Chip)';
      subCategory = subCategory || 'Flip-Chip Bare Silicon Die BGA';
    } else {
      category = category || 'Integrated Circuit (IC)';
      subCategory = subCategory || `${component.packageType || 'Standard'} Semiconductor Device`;
    }
  }

  return {
    manufacturer,
    category,
    subCategory,
    formFactor,
    isCpuOrX64,
  };
}
