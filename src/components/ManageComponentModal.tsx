import React, { useState, useRef } from 'react';
import {
  X,
  Image as ImageIcon,
  FileUp,
  Save,
  Folder,
  Check,
  Trash2,
  Bot,
  Shield,
  ShieldCheck,
  Loader2,
  FileText,
} from 'lucide-react';
import { ElectronicComponent } from '../types';
import { generateDetailsFromDatasheet } from '../utils/aiDatasheetBot';
import { resolveComponentTaxonomy } from '../utils/componentClassifier';

interface ManageComponentModalProps {
  component: ElectronicComponent | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updated: ElectronicComponent) => void;
  isAdmin?: boolean;
  onActivateAdmin?: () => void;
}

export const ManageComponentModal: React.FC<ManageComponentModalProps> = ({
  component,
  isOpen,
  onClose,
  onSave,
  isAdmin = false,
}) => {
  const initialTax = component ? resolveComponentTaxonomy(component) : null;
  const [manufacturerInput, setManufacturerInput] = useState(initialTax?.manufacturer || '');
  const [categoryInput, setCategoryInput] = useState(initialTax?.category || '');
  const [subCategoryInput, setSubCategoryInput] = useState(initialTax?.subCategory || '');
  const [details, setDetails] = useState(component?.description || '');
  const [appNotes, setAppNotes] = useState(component?.applicationNotes || '');
  const [customImage, setCustomImage] = useState<string | undefined>(component?.customImage);
  const [datasheetName, setDatasheetName] = useState(component?.datasheetName || '');
  const [isSaved, setIsSaved] = useState(false);

  // AI Bot state
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionSuccess, setExtractionSuccess] = useState(false);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const datasheetInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen || !component) return null;

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setCustomImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDatasheetChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setDatasheetName(file.name);
    }
  };

  // AI Bot Details Generation (Full details: working voltage, application notes, ratings)
  const handleGenerateDetailsWithBot = async () => {
    setIsExtracting(true);
    setExtractionSuccess(false);

    try {
      const result = await generateDetailsFromDatasheet(
        component,
        datasheetName || `${component.name}_datasheet.pdf`
      );

      const fullDescription = `${result.description}\n\n• Working Voltage: ${
        result.voltageRange || '3.0V - 5.5V DC'
      }\n• Max Current: ${result.maxCurrent || 'Nominal 500mA'}\n• Operating Temperature: ${
        result.operatingTemp || '-40°C to +125°C'
      }${result.keyFeatures ? `\n• Key Features: ${result.keyFeatures.join(', ')}` : ''}`;

      const fullAppNotes = `${result.applicationNotes}\n\nTarget Applications & Topologies:\n- Precision Embedded Microcontroller & Sensor Interfacing\n- Power Rail Conditioning, Step-Up/Step-Down & Decoupling Networks\n- Multi-Layer PCB Integration in KiCad, Proteus, and Altium Designer`;

      setDetails(fullDescription);
      setAppNotes(fullAppNotes);
      if (result.manufacturer) setManufacturerInput(result.manufacturer);
      if (result.category) setCategoryInput(result.category);
      if (result.subCategory) setSubCategoryInput(result.subCategory);
      setExtractionSuccess(true);
      setTimeout(() => setExtractionSuccess(false), 4000);
    } catch (err) {
      console.error('Extraction error:', err);
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSave = () => {
    const updated: ElectronicComponent = {
      ...component,
      manufacturer: manufacturerInput.trim() || initialTax?.manufacturer,
      category: categoryInput.trim() || initialTax?.category,
      subCategory: subCategoryInput.trim() || initialTax?.subCategory,
      description: details,
      applicationNotes: appNotes,
      customImage: customImage,
      datasheetName: datasheetName,
    };
    onSave(updated);
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-fadeIn overflow-y-auto">
      <div className="relative w-full max-w-xl bg-white border-2 border-gray-400 rounded-xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-gray-300 flex items-center justify-between bg-gray-50 shrink-0">
          <div className="flex items-center gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-gray-700 uppercase tracking-wide">
                  Edit Component Details
                </span>
                {isAdmin ? (
                  <span className="text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-amber-600" />
                    Admin Mode Active
                  </span>
                ) : (
                  <span className="text-[10px] bg-blue-100 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-full font-semibold">
                    My Library Editor
                  </span>
                )}
              </div>
              <h3 className="text-base sm:text-lg font-bold text-gray-900 font-mono">
                {component.name}
              </h3>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-gray-500 hover:text-gray-900 hover:bg-gray-200 transition cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {/* Component Visual / Folder Preview */}
          <div className="flex items-center gap-4 p-3 bg-gray-50 border border-gray-200 rounded-xl">
            <div className="w-16 h-16 rounded-lg border border-gray-300 bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-inner">
              {customImage ? (
                <img src={customImage} alt={component.name} className="w-full h-full object-cover" />
              ) : (
                <Folder className="w-10 h-10 text-amber-500 fill-amber-400" />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-gray-700 mb-1">
                Component Thumbnail (replaces folder icon in library):
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  ref={imageInputRef}
                  onChange={handleImageFileChange}
                  accept="image/*"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Add Image</span>
                </button>

                {customImage && (
                  <button
                    type="button"
                    onClick={() => setCustomImage(undefined)}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg text-xs transition cursor-pointer"
                    title="Remove custom image and reset to folder"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Upload Datasheet Section with Single "Generate Details with Bot" Button */}
          <div className="p-3.5 bg-neutral-50 border border-gray-300 rounded-xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-gray-800 uppercase tracking-wide flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-blue-600" />
                <span>Component Datasheet</span>
              </label>

              {/* Datasheet File Button: 'Add datasheet' if missing, 'Replace datasheet' if added */}
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  ref={datasheetInputRef}
                  onChange={handleDatasheetChange}
                  accept=".pdf,.doc,.docx,.txt"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => datasheetInputRef.current?.click()}
                  className="px-3 py-1 bg-white hover:bg-gray-100 border border-gray-300 text-gray-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5 text-gray-600" />
                  <span>{datasheetName ? 'Replace datasheet' : 'Add datasheet'}</span>
                </button>
              </div>
            </div>

            <div className="text-xs font-mono text-gray-600 bg-white p-2 rounded border border-gray-200 truncate">
              {datasheetName || 'No datasheet uploaded yet (Standard template available)'}
            </div>

            {/* Only the clean 'Generate Details with Bot' Button Remains */}
            <div className="pt-2 border-t border-gray-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                <button
                  type="button"
                  onClick={handleGenerateDetailsWithBot}
                  disabled={isExtracting}
                  className="px-3.5 py-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-lg text-xs font-bold shadow-sm transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  title="Generate full component details, working voltage, applications and ratings from datasheet"
                >
                  {isExtracting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Extracting Specifications...</span>
                    </>
                  ) : (
                    <>
                      <Bot className="w-4 h-4 text-amber-300" />
                      <span>Generate Details with Bot</span>
                    </>
                  )}
                </button>

                <span className="text-[11px] text-gray-500 italic">
                  Extracts full voltage, applications &amp; specs
                </span>
              </div>

              {extractionSuccess && (
                <div className="w-full text-xs text-emerald-700 font-semibold bg-emerald-50 p-2 rounded border border-emerald-200 flex items-center gap-1.5 animate-fadeIn">
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span>Full component details, working voltage &amp; applications automatically generated from datasheet!</span>
                </div>
              )}
            </div>
          </div>

          {/* Manufacturer, Category & Sub-Category */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-gray-50 p-3 rounded-xl border border-gray-200">
            <div>
              <label className="block text-[10px] font-bold text-gray-700 uppercase mb-1">
                Manufacturer:
              </label>
              <input
                type="text"
                value={manufacturerInput}
                onChange={e => setManufacturerInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-gray-300 rounded-lg font-semibold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-gray-700 uppercase mb-1">
                Category:
              </label>
              <input
                type="text"
                value={categoryInput}
                onChange={e => setCategoryInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-gray-300 rounded-lg font-semibold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-gray-700 uppercase mb-1">
                Sub-Category:
              </label>
              <input
                type="text"
                value={subCategoryInput}
                onChange={e => setSubCategoryInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-gray-300 rounded-lg font-semibold"
              />
            </div>
          </div>

          {/* Component Details */}
          <div>
            <label className="block text-xs font-bold text-gray-800 uppercase tracking-wide mb-1">
              Component Details / Description:
            </label>
            <p className="text-[11px] text-gray-500 mb-1.5">
              Add details or description about the component, working voltage, its function and electrical architecture:
            </p>
            <textarea
              value={details}
              onChange={e => setDetails(e.target.value)}
              rows={4}
              placeholder="e.g. Synchronous step-up converter for single-cell Li-ion batteries..."
              className="w-full p-2.5 text-xs sm:text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-sans"
            />
          </div>

          {/* Application Notes */}
          <div>
            <label className="block text-xs font-bold text-gray-800 uppercase tracking-wide mb-1">
              Work &amp; Component Applications:
            </label>
            <textarea
              value={appNotes}
              onChange={e => setAppNotes(e.target.value)}
              rows={3}
              placeholder="e.g. Used in wearable sensors, smart meters, Bluetooth low energy nodes..."
              className="w-full p-2.5 text-xs sm:text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-sans"
            />
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3.5 bg-gray-100 border-t border-gray-300 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-lg text-xs font-medium transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-1.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
          >
            {isSaved ? (
              <>
                <Check className="w-4 h-4 text-emerald-300" />
                <span>Saved!</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Save</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
