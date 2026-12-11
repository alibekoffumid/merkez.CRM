import React, { useState, useEffect, useMemo, useRef } from 'react';
import Barcode from 'react-barcode';
import { 
  Printer, 
  X, 
  Tag, 
  Check, 
  Sliders, 
  ChevronLeft, 
  ChevronRight, 
  Eye, 
  Maximize2, 
  RotateCcw,
  Sparkles,
  Layers,
  Store
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ModalPortal from '../../components/Common/ModalPortal';

export const STICKER_PRESETS = [
  { id: '40x20', name: '40 × 20 mm', width: 40, height: 20, desc: 'Standart Mini' },
  { id: '40x25', name: '40 × 25 mm', width: 40, height: 25, desc: 'Kompakt' },
  { id: '50x30', name: '50 × 30 mm', width: 50, height: 30, desc: 'Orta Universal' },
  { id: '58x40', name: '58 × 40 mm', width: 58, height: 40, desc: 'Standart Böyük' },
  { id: '58x60', name: '58 × 60 mm', width: 58, height: 60, desc: 'Geniş / Uzun' },
  { id: 'custom', name: 'Fərdi ölçü', width: 40, height: 20, desc: 'İstənilən mm' },
];

export function getStickerScale(widthMm, heightMm) {
  const w = Number(widthMm) || 40;
  const h = Number(heightMm) || 20;

  // Scale factors relative to 40x20
  const hRatio = h / 20;
  const wRatio = w / 40;

  return {
    widthMm: w,
    heightMm: h,
    barcodeWidth: Math.max(0.72, Math.min(0.8 * wRatio, 1.4)),
    barcodeHeight: Math.max(14, Math.min(16 * hRatio, 54)),
    barcodeFontSize: Math.max(7.5, Math.min(8.2 * Math.min(wRatio, hRatio), 11)),
    titleFontSize: Math.max(8, Math.min(8.5 * Math.min(wRatio, hRatio), 13)),
    titleMaxHeight: Math.max(17, Math.min(19 * hRatio, 46)),
    priceFontSize: Math.max(10.5, Math.min(12 * Math.min(wRatio, hRatio), 18)),
    storeFontSize: Math.max(6.5, Math.min(7.5 * Math.min(wRatio, hRatio), 11)),
    padding: `${Math.max(0.6, 0.7 * hRatio).toFixed(1)}mm ${Math.max(1, 1.5 * wRatio).toFixed(1)}mm ${Math.max(0.7, 0.9 * hRatio).toFixed(1)}mm ${Math.max(1, 1.5 * wRatio).toFixed(1)}mm`,
  };
}

const STORAGE_KEY = 'merkez_sticker_label_config_v2';

const ProductStickerTemplate = ({ items, onPrintComplete, defaultStoreName = 'MƏRKƏZ' }) => {
  const { i18n } = useTranslation();
  const lang = i18n.language || 'az';

  // Load saved preferences from localStorage
  const savedConfig = useMemo(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // fallback
    }
    return null;
  }, []);

  const [selectedPresetId, setSelectedPresetId] = useState(savedConfig?.presetId || '40x20');
  const [customWidth, setCustomWidth] = useState(savedConfig?.customWidth || 40);
  const [customHeight, setCustomHeight] = useState(savedConfig?.customHeight || 20);

  const [showPrice, setShowPrice] = useState(savedConfig?.showPrice ?? true);
  const [showBarcodeText, setShowBarcodeText] = useState(savedConfig?.showBarcodeText ?? true);
  const [showStoreName, setShowStoreName] = useState(savedConfig?.showStoreName ?? false);
  const [storeName, setStoreName] = useState(savedConfig?.storeName || defaultStoreName);

  const [copiesMode, setCopiesMode] = useState('single'); // 'single' | 'stock' | 'custom'
  const [customCopies, setCustomCopies] = useState(1);
  const [rememberSize, setRememberSize] = useState(true);

  const [previewIndex, setPreviewIndex] = useState(0);
  const [isPrinting, setIsPrinting] = useState(false);
  const printContainerRef = useRef(null);

  // Active Dimensions
  const activeDimensions = useMemo(() => {
    if (selectedPresetId === 'custom') {
      const w = Math.max(20, Math.min(Number(customWidth) || 40, 150));
      const h = Math.max(15, Math.min(Number(customHeight) || 20, 150));
      return { width: w, height: h };
    }
    const preset = STICKER_PRESETS.find(p => p.id === selectedPresetId) || STICKER_PRESETS[0];
    return { width: preset.width, height: preset.height };
  }, [selectedPresetId, customWidth, customHeight]);

  const scale = useMemo(() => {
    return getStickerScale(activeDimensions.width, activeDimensions.height);
  }, [activeDimensions]);

  // Compute total stickers and flattened print list
  const printList = useMemo(() => {
    if (!items || items.length === 0) return [];
    const list = [];
    items.forEach((item) => {
      let qty = 1;
      if (copiesMode === 'stock') {
        const stock = Math.max(1, Math.round(Number(item.stock_quantity ?? item.quantity ?? 1)));
        qty = isNaN(stock) ? 1 : stock;
      } else if (copiesMode === 'custom') {
        qty = Math.max(1, Math.round(Number(customCopies) || 1));
      }
      for (let i = 0; i < qty; i++) {
        list.push({ ...item, _copyIndex: i + 1, _totalCopies: qty });
      }
    });
    return list;
  }, [items, copiesMode, customCopies]);

  // Handle Save settings
  const handleSavePreferences = () => {
    if (!rememberSize) return;
    try {
      const toSave = {
        presetId: selectedPresetId,
        customWidth: activeDimensions.width,
        customHeight: activeDimensions.height,
        showPrice,
        showBarcodeText,
        showStoreName,
        storeName,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
    } catch {
      // ignore
    }
  };

  // Trigger isolated iframe print so Chrome honors exact @page { size: Wmm Hmm; margin: 0; } without shrinking
  const handlePrint = () => {
    handleSavePreferences();
    setIsPrinting(true);

    setTimeout(() => {
      const containerHtml = printContainerRef.current?.innerHTML || '';
      if (!containerHtml) {
        setIsPrinting(false);
        return;
      }

      const wMm = activeDimensions.width;
      const hMm = activeDimensions.height;
      const printHtml = `
        <!DOCTYPE html>
        <html lang="az">
        <head>
          <meta charset="utf-8">
          <title>Etiket Çapı (${wMm}x${hMm}mm)</title>
          <style>
            @page {
              size: ${wMm}mm ${hMm}mm;
              margin: 0;
            }
            * {
              box-sizing: border-box;
              margin: 0;
              padding: 0;
            }
            html, body {
              width: ${wMm}mm;
              margin: 0;
              padding: 0;
              background: #fff;
              color: #000;
              font-family: "Segoe UI", Arial, Roboto, sans-serif;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .sticker-page {
              width: ${wMm}mm;
              height: ${hMm}mm;
              max-height: ${hMm}mm;
              padding: ${scale.padding};
              overflow: hidden;
              page-break-after: always;
              break-after: page;
              page-break-inside: avoid;
              break-inside: avoid;
              background: #fff;
            }
            .sticker-page:last-child {
              page-break-after: auto;
              break-after: auto;
            }
            .sticker-layout {
              width: 100%;
              height: 100%;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              align-items: center;
              text-align: center;
            }
            .sticker-store-name {
              font-size: ${scale.storeFontSize}px;
              font-weight: 700;
              text-transform: uppercase;
              letter-spacing: 0.4px;
              line-height: 1;
              max-width: 100%;
              overflow: hidden;
              white-space: nowrap;
              text-overflow: ellipsis;
            }
            .sticker-title {
              font-size: ${scale.titleFontSize}px;
              font-weight: 800;
              line-height: 1.08;
              max-height: ${scale.titleMaxHeight}px;
              width: 100%;
              overflow: hidden;
              word-break: break-word;
              display: -webkit-box;
              -webkit-line-clamp: 2;
              -webkit-box-orient: vertical;
            }
            .sticker-barcode-wrapper {
              width: 100%;
              display: flex;
              justify-content: center;
              align-items: center;
              overflow: hidden;
              margin: auto 0;
            }
            .sticker-barcode-wrapper svg {
              max-width: 100%;
              height: auto;
              display: block;
              shape-rendering: crispEdges;
            }
            .sticker-price {
              width: 100%;
              text-align: center;
              line-height: 1;
              display: flex;
              justify-content: center;
              align-items: baseline;
            }
            .sticker-price-value {
              font-size: ${scale.priceFontSize}px;
              font-weight: 900;
              letter-spacing: -0.2px;
            }
          </style>
        </head>
        <body>
          ${containerHtml}
        </body>
        </html>
      `;

      const isMobileBrowser = typeof navigator !== 'undefined' && /android|iphone|ipad|ipod/i.test(navigator.userAgent || '');
      if (isMobileBrowser) {
        const printWin = window.open('', '_blank');
        if (printWin) {
          printWin.document.open();
          printWin.document.write(printHtml);
          printWin.document.close();
          setTimeout(() => {
            try {
              printWin.focus();
              printWin.print();
            } catch (e) {
              console.warn('Mobile popup print error:', e);
            }
            setIsPrinting(false);
            if (onPrintComplete) onPrintComplete();
          }, 250);
          return;
        }
      }

      try {
        let iframe = document.getElementById('product-sticker-print-iframe');
        if (!iframe) {
          iframe = document.createElement('iframe');
          iframe.id = 'product-sticker-print-iframe';
          iframe.style.position = 'fixed';
          iframe.style.top = '-9999px';
          iframe.style.left = '-9999px';
          iframe.style.width = '200px';
          iframe.style.height = '200px';
          iframe.style.border = 'none';
          iframe.style.opacity = '0';
          document.body.appendChild(iframe);
        }

        const doc = iframe.contentDocument || iframe.contentWindow?.document;
        if (doc && iframe.contentWindow) {
          doc.open();
          doc.write(printHtml);
          doc.close();

          let completed = false;
          const finishPrint = () => {
            if (completed) return;
            completed = true;
            setIsPrinting(false);
            if (onPrintComplete) onPrintComplete();
          };

          iframe.contentWindow.addEventListener('afterprint', finishPrint, { once: true });

          setTimeout(() => {
            try {
              iframe.contentWindow.focus();
              iframe.contentWindow.print();
            } catch (printErr) {
              console.warn('Sticker iframe print error:', printErr);
            } finally {
              // Fallback reset in case afterprint does not fire in a browser environment
              setTimeout(() => {
                if (!completed) setIsPrinting(false);
              }, 1200);
            }
          }, 250);
          return;
        }
      } catch (err) {
        console.warn('Sticker iframe setup failed, falling back to window.print:', err);
      }

      const handleAfterPrint = () => {
        window.removeEventListener('afterprint', handleAfterPrint);
        setIsPrinting(false);
        if (onPrintComplete) onPrintComplete();
      };
      window.addEventListener('afterprint', handleAfterPrint);
      window.print();
    }, 200);
  };

  if (!items || items.length === 0) return null;

  const currentPreviewItem = items[previewIndex] || items[0];
  const previewBarcodeValue = currentPreviewItem?.barcode || currentPreviewItem?.id?.replace(/-/g, '').substring(0, 10) || '200000000001';
  const rawPrice = currentPreviewItem?.sale_price ?? currentPreviewItem?.price ?? currentPreviewItem?.sell_price ?? 0;
  const displayPrice = isNaN(rawPrice) ? rawPrice : Number(rawPrice).toFixed(2);

  // Aspect ratio for preview card
  const aspectRatio = activeDimensions.width / activeDimensions.height;

  return (
    <ModalPortal>
      {/* Dynamic Print Style Tag injecting exact @page dimensions */}
      <style>
        {`
          @page {
            size: ${activeDimensions.width}mm ${activeDimensions.height}mm;
            margin: 0;
          }
          @media print {
            :root, html, body {
              --sticker-width: ${activeDimensions.width}mm;
              --sticker-height: ${activeDimensions.height}mm;
              --sticker-page-size: ${activeDimensions.width}mm ${activeDimensions.height}mm;
              width: ${activeDimensions.width}mm !important;
            }
            .print-only-container {
              width: ${activeDimensions.width}mm !important;
            }
            .sticker-page {
              width: ${activeDimensions.width}mm !important;
              height: ${activeDimensions.height}mm !important;
              max-height: ${activeDimensions.height}mm !important;
              padding: ${scale.padding} !important;
            }
            .sticker-title {
              font-size: ${scale.titleFontSize}px !important;
              max-height: ${scale.titleMaxHeight}px !important;
            }
            .sticker-price-value {
              font-size: ${scale.priceFontSize}px !important;
            }
            .sticker-store-name {
              font-size: ${scale.storeFontSize}px !important;
            }
          }
        `}
      </style>

      {/* 1. Modal Dialog UI (Screen Only) */}
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto no-print">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-gray-100 flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-150">
          
          {/* Header */}
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-white/15 rounded-xl backdrop-blur-md">
                <Printer className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="font-black text-base tracking-tight flex items-center gap-2">
                  {lang === 'az' ? 'Barkodlu Termo-Etiket Çapı' : 'Печать термоэтикеток со штрихкодом'}
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/20 text-white">
                    {items.length} {lang === 'az' ? 'məhsul' : 'тов.'}
                  </span>
                </h3>
                <p className="text-xs text-blue-100 font-medium">
                  {lang === 'az' 
                    ? 'Ölçünü platformada seçin — printer parametrlərinə girməyə ehtiyac yoxdur' 
                    : 'Выберите размер наклейки — принтер настроится автоматически'}
                </p>
              </div>
            </div>
            <button 
              onClick={onPrintComplete}
              className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
              title={lang === 'az' ? 'Bağla' : 'Закрыть'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Modal Body */}
          <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-12 gap-6">
            
            {/* Left Column: Size Presets & Configurations (7 Cols) */}
            <div className="md:col-span-7 space-y-5">
              
              {/* Preset Selector */}
              <div>
                <label className="text-xs font-black uppercase text-gray-700 tracking-wider flex items-center justify-between mb-2.5">
                  <span className="flex items-center gap-1.5">
                    <Maximize2 className="w-3.5 h-3.5 text-blue-600" />
                    {lang === 'az' ? 'Termo-etiket ölçüsü:' : 'Размер термоэтикетки:'}
                  </span>
                  <span className="text-[11px] text-blue-600 font-bold bg-blue-50 px-2 py-0.5 rounded">
                    {activeDimensions.width} × {activeDimensions.height} mm
                  </span>
                </label>

                <div className="grid grid-cols-3 gap-2">
                  {STICKER_PRESETS.map((preset) => {
                    const isSelected = selectedPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelectedPresetId(preset.id)}
                        className={`p-2.5 rounded-xl border text-left transition-all relative ${
                          isSelected 
                            ? 'border-blue-600 bg-blue-50/70 shadow-sm ring-1 ring-blue-500' 
                            : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className={`text-xs font-black ${isSelected ? 'text-blue-900' : 'text-gray-900'}`}>
                            {preset.name}
                          </span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                        </div>
                        <span className="text-[10px] text-gray-500 block mt-0.5 leading-tight font-medium">
                          {preset.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Dimensions Input if 'custom' is selected */}
                {selectedPresetId === 'custom' && (
                  <div className="mt-3 p-3 bg-gray-50 rounded-xl border border-gray-200 flex items-center gap-3 animate-in fade-in">
                    <div className="flex-1">
                      <label className="text-[10px] font-bold text-gray-500 block mb-1">
                        {lang === 'az' ? 'Eni (mm):' : 'Ширина (мм):'}
                      </label>
                      <input 
                        type="number"
                        min="20"
                        max="150"
                        value={customWidth}
                        onChange={(e) => setCustomWidth(Math.max(20, Math.min(150, Number(e.target.value) || 20)))}
                        className="w-full bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-bold focus:ring-1 focus:ring-blue-500 outline-none"
                      />
                    </div>
                    <span className="text-gray-400 font-black mt-4">×</span>
                    <div className="flex-1">
                      <label className="text-[10px] font-bold text-gray-500 block mb-1">
                        {lang === 'az' ? 'Hündürlük (mm):' : 'Высота (мм):'}
                      </label>
                      <input 
                        type="number"
                        min="15"
                        max="150"
                        value={customHeight}
                        onChange={(e) => setCustomHeight(Math.max(15, Math.min(150, Number(e.target.value) || 15)))}
                        className="w-full bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-bold focus:ring-1 focus:ring-blue-500 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Copies Selection */}
              <div>
                <label className="text-xs font-black uppercase text-gray-700 tracking-wider flex items-center gap-1.5 mb-2.5">
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  {lang === 'az' ? 'Nüsxə / Say tənzimləməsi:' : 'Тираж / Количество копий:'}
                </label>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setCopiesMode('single')}
                    className={`py-2 px-3 rounded-xl border text-center transition-all ${
                      copiesMode === 'single'
                        ? 'border-blue-600 bg-blue-50 text-blue-800 font-bold shadow-sm'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50 text-xs font-medium'
                    }`}
                  >
                    <span className="text-xs block font-bold">{lang === 'az' ? '1 ədəd' : 'По 1 шт'}</span>
                    <span className="text-[10px] text-gray-400 block mt-0.5">{lang === 'az' ? 'Hər məhsuldan' : 'Каждого'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCopiesMode('stock')}
                    className={`py-2 px-3 rounded-xl border text-center transition-all ${
                      copiesMode === 'stock'
                        ? 'border-blue-600 bg-blue-50 text-blue-800 font-bold shadow-sm'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50 text-xs font-medium'
                    }`}
                  >
                    <span className="text-xs block font-bold">{lang === 'az' ? 'Anbar qalığı' : 'По остатку'}</span>
                    <span className="text-[10px] text-gray-400 block mt-0.5">{lang === 'az' ? 'Qalıq qədər' : 'На складе'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCopiesMode('custom')}
                    className={`py-2 px-3 rounded-xl border text-center transition-all ${
                      copiesMode === 'custom'
                        ? 'border-blue-600 bg-blue-50 text-blue-800 font-bold shadow-sm'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50 text-xs font-medium'
                    }`}
                  >
                    <span className="text-xs block font-bold">{lang === 'az' ? 'Xüsusi say' : 'Свой тираж'}</span>
                    <span className="text-[10px] text-gray-400 block mt-0.5">{lang === 'az' ? 'Əl ilə daxil et' : 'Указать'}</span>
                  </button>
                </div>

                {copiesMode === 'custom' && (
                  <div className="mt-2.5 flex items-center gap-3 p-2.5 bg-gray-50 rounded-xl border border-gray-200 animate-in fade-in">
                    <span className="text-xs font-bold text-gray-600">
                      {lang === 'az' ? 'Hər məhsul üçün etiket sayı:' : 'Копий каждого товара:'}
                    </span>
                    <input 
                      type="number"
                      min="1"
                      max="1000"
                      value={customCopies}
                      onChange={(e) => setCustomCopies(Math.max(1, Number(e.target.value) || 1))}
                      className="w-20 bg-white border border-gray-300 rounded-lg px-2.5 py-1 text-xs font-bold text-center focus:ring-1 focus:ring-blue-500 outline-none"
                    />
                    <span className="text-xs text-gray-400 font-medium">{lang === 'az' ? 'ədəd' : 'шт'}</span>
                  </div>
                )}
              </div>

              {/* Label Content Toggles */}
              <div className="p-3.5 bg-gray-50 rounded-xl border border-gray-200/80 space-y-2.5">
                <span className="text-[11px] font-black uppercase text-gray-500 tracking-wider block">
                  {lang === 'az' ? 'Etiketdə görünən məlumatlar:' : 'Отображение на этикетке:'}
                </span>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input 
                      type="checkbox"
                      checked={showPrice}
                      onChange={(e) => setShowPrice(e.target.checked)}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                    />
                    <span className="font-bold text-gray-700">{lang === 'az' ? 'Satış qiyməti' : 'Цена продажи'}</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input 
                      type="checkbox"
                      checked={showBarcodeText}
                      onChange={(e) => setShowBarcodeText(e.target.checked)}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                    />
                    <span className="font-bold text-gray-700">{lang === 'az' ? 'Barkod rəqəmləri' : 'Цифры штрихкода'}</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer select-none col-span-2">
                    <input 
                      type="checkbox"
                      checked={showStoreName}
                      onChange={(e) => setShowStoreName(e.target.checked)}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                    />
                    <span className="font-bold text-gray-700">{lang === 'az' ? 'Mağaza adı (Üst başlıqda)' : 'Название магазина (сверху)'}</span>
                  </label>
                </div>

                {showStoreName && (
                  <div className="pt-2 animate-in fade-in">
                    <input 
                      type="text"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      placeholder={lang === 'az' ? 'Mağaza adı...' : 'Название магазина...'}
                      className="w-full bg-white border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-bold outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                )}
              </div>

              {/* Remember Size Toggle */}
              <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-gray-600">
                <input 
                  type="checkbox"
                  checked={rememberSize}
                  onChange={(e) => setRememberSize(e.target.checked)}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                />
                <span className="font-medium">
                  {lang === 'az' 
                    ? 'Bu ölçünü sonrakı çaplar üçün yadda saxla' 
                    : 'Запомнить этот размер по умолчанию для будущих печатей'}
                </span>
              </label>

            </div>

            {/* Right Column: Live Interactive Preview (5 Cols) */}
            <div className="md:col-span-5 flex flex-col justify-between bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-black uppercase text-slate-700 tracking-wider flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-blue-600" />
                    {lang === 'az' ? 'Canlı Baxış:' : 'Предпросмотр:'}
                  </span>
                  
                  {items.length > 1 && (
                    <div className="flex items-center gap-1 bg-white px-2 py-0.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600">
                      <button 
                        type="button" 
                        onClick={() => setPreviewIndex((prev) => (prev > 0 ? prev - 1 : items.length - 1))}
                        className="p-0.5 hover:text-blue-600 transition-colors"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[11px] px-1">{previewIndex + 1} / {items.length}</span>
                      <button 
                        type="button" 
                        onClick={() => setPreviewIndex((prev) => (prev < items.length - 1 ? prev + 1 : 0))}
                        className="p-0.5 hover:text-blue-600 transition-colors"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Sticker Canvas Preview Box */}
                <div className="w-full py-4 flex items-center justify-center">
                  <div 
                    className="bg-white rounded-md shadow-md border border-slate-300 flex flex-col justify-between items-center text-center transition-all duration-200 overflow-hidden"
                    style={{
                      width: '100%',
                      maxWidth: '240px',
                      aspectRatio: `${activeDimensions.width} / ${activeDimensions.height}`,
                      padding: '8px 10px',
                    }}
                  >
                    {/* Optional Store Name */}
                    {showStoreName && (
                      <div 
                        className="font-bold text-slate-500 uppercase tracking-wider overflow-hidden text-ellipsis whitespace-nowrap w-full"
                        style={{ fontSize: `${scale.storeFontSize * 1.05}px` }}
                      >
                        {storeName || 'MƏRKƏZ'}
                      </div>
                    )}

                    {/* Product Name */}
                    <div 
                      className="font-black text-black leading-tight overflow-hidden w-full"
                      style={{ 
                        fontSize: `${scale.titleFontSize * 1.05}px`,
                        maxHeight: `${scale.titleMaxHeight * 1.1}px`,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                      }}
                      title={currentPreviewItem?.name}
                    >
                      {currentPreviewItem?.name || 'Məhsul adı'}
                    </div>

                    {/* Barcode SVG */}
                    <div className="w-full flex justify-center items-center my-auto overflow-hidden">
                      <Barcode 
                        value={previewBarcodeValue}
                        format="CODE128"
                        width={scale.barcodeWidth * 0.95}
                        height={scale.barcodeHeight * 0.9}
                        fontSize={scale.barcodeFontSize}
                        margin={0}
                        textMargin={1}
                        displayValue={showBarcodeText}
                        background="transparent"
                      />
                    </div>

                    {/* Price */}
                    {showPrice && (
                      <div className="w-full text-center">
                        <span 
                          className="font-black text-black tracking-tight"
                          style={{ fontSize: `${scale.priceFontSize * 1.05}px` }}
                        >
                          {displayPrice} ₼
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-center mt-1">
                  <span className="inline-block text-[11px] font-bold text-slate-500 bg-white px-2.5 py-1 rounded-full border border-slate-200 shadow-2xs">
                    📏 {activeDimensions.width} mm × {activeDimensions.height} mm
                  </span>
                </div>
              </div>

              {/* Total Summary Box */}
              <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-600">
                  {lang === 'az' ? 'Çap sayı:' : 'Всего этикеток:'}
                </span>
                <span className="font-black text-sm text-blue-600 bg-blue-100/70 px-2 py-0.5 rounded-lg">
                  {printList.length} {lang === 'az' ? 'ədəd' : 'шт'}
                </span>
              </div>
            </div>

          </div>

          {/* Modal Footer Actions */}
          <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
            <button
              type="button"
              onClick={onPrintComplete}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-100 transition-colors"
            >
              {lang === 'az' ? 'İmtina et' : 'Отмена'}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={isPrinting || printList.length === 0}
              className="flex items-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white px-6 py-2.5 rounded-xl text-xs font-black shadow-md shadow-blue-500/20 hover:shadow-lg transition-all active:scale-[0.98] disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              {isPrinting ? (
                <span>{lang === 'az' ? 'Çapa hazırlanır...' : 'Подготовка...'}</span>
              ) : (
                <span>
                  {lang === 'az' 
                    ? `Çap Et (${printList.length} etiket)` 
                    : `Печать (${printList.length} шт)`}
                </span>
              )}
            </button>
          </div>

        </div>
      </div>

      {/* 2. Print-Only Container (Rendered to Paper / Copied into isolated print iframe) */}
      <div ref={printContainerRef} className="print-only-container">
        {printList.map((item, index) => {
          const barcodeValue = item.barcode || item.id?.replace(/-/g, '').substring(0, 10) || '00000000';
          const itemPrice = item.sale_price ?? item.price ?? item.sell_price ?? 0;
          const priceFormatted = isNaN(itemPrice) ? itemPrice : Number(itemPrice).toFixed(2);

          return (
            <div key={`${item.id}-${index}`} className="sticker-page">
              <div className="sticker-layout">
                {/* 1. Optional Store Name */}
                {showStoreName && (
                  <div className="sticker-store-name">
                    {storeName || 'MƏRKƏZ'}
                  </div>
                )}

                {/* 2. Product Title */}
                <div className="sticker-title" title={item.name}>
                  {item.name}
                </div>

                {/* 3. Linear Barcode */}
                <div className="sticker-barcode-wrapper">
                  <Barcode 
                    value={barcodeValue} 
                    format="CODE128" 
                    width={scale.barcodeWidth} 
                    height={scale.barcodeHeight} 
                    fontSize={scale.barcodeFontSize}
                    margin={0}
                    textMargin={1}
                    displayValue={showBarcodeText}
                    background="transparent"
                  />
                </div>

                {/* 4. Product Price */}
                {showPrice && (
                  <div className="sticker-price">
                    <span className="sticker-price-value">{priceFormatted} ₼</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </ModalPortal>
  );
};

export default ProductStickerTemplate;
