import React, { useRef, useState, useEffect } from 'react';
import { Pen, RotateCcw, Check, X, Loader2, AlertTriangle } from 'lucide-react';
import { uploadDataUrlToSupabase } from '../../services/supabaseStorageService';

interface DigitalSignaturePadProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (signatureUrl: string) => void;
  title?: string;
  signerName?: string;
  uploadToStorage?: boolean;
}

export const DigitalSignaturePad: React.FC<DigitalSignaturePadProps> = ({
  isOpen,
  onClose,
  onSave,
  title = 'Bubuhi Tanda Tangan Digital',
  signerName = '',
  uploadToStorage = true
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && canvasRef.current) {
      setUploadError(null);
      setIsUploading(false);
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.strokeStyle = '#1e3a8a'; // Blue pen ink
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
      clearCanvas();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || isUploading) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setUploadError(null);
    setIsDrawing(true);
    setHasDrawn(true);
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.beginPath();
    ctx.moveTo(clientX - rect.left, clientY - rect.top);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing || isUploading) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
    setUploadError(null);
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isUploading) return;
    const dataUrl = canvas.toDataURL('image/png');
    if (!uploadToStorage) {
      onSave(dataUrl);
      onClose();
      return;
    }

    setUploadError(null);
    setIsUploading(true);
    try {
      const res = await uploadDataUrlToSupabase(
        dataUrl,
        'profil-sekolah',
        `ttd-${signerName || 'pejabat'}-${Date.now()}`,
        { preserveTransparency: true, forcePng: true, maxWidth: 800 }
      );
      if (!res.ok || !res.url) {
        setUploadError(
          res.error ||
            'Gagal mengunggah tanda tangan ke Supabase Storage. Goresan tanda tangan Anda tetap aman—silakan coba lagi.'
        );
        return;
      }
      onSave(res.url);
      onClose();
    } catch (err: any) {
      setUploadError(
        err?.message ||
          'Terjadi gangguan saat menyimpan tanda tangan ke Supabase Storage. Coretan tetap tersimpan di kanvas.'
      );
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2">
            <Pen className="w-5 h-5 text-blue-700" />
            <h3 className="font-semibold text-slate-800 text-sm sm:text-base">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            className="p-1 rounded-lg hover:bg-slate-200 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5">
          {signerName && (
            <p className="text-xs text-slate-600 mb-2">
              Penandatangan: <span className="font-semibold text-slate-900">{signerName}</span>
            </p>
          )}

          <div className="relative border-2 border-dashed border-slate-300 rounded-lg bg-slate-50/50 touch-none overflow-hidden">
            <canvas
              ref={canvasRef}
              width={380}
              height={180}
              className="w-full h-44 cursor-crosshair"
              onMouseDown={startDrawing}
              onMouseMove={draw}
              onMouseUp={stopDrawing}
              onMouseLeave={stopDrawing}
              onTouchStart={startDrawing}
              onTouchMove={draw}
              onTouchEnd={stopDrawing}
            />
            {!hasDrawn && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400">
                <Pen className="w-6 h-6 mb-1 opacity-50" />
                <span className="text-xs">Tuliskan tanda tangan Anda di sini menggunakan mouse atau jari/stylus</span>
              </div>
            )}
            <div className="absolute bottom-2 left-4 right-4 border-b border-slate-300 pointer-events-none" />
          </div>

          {uploadError && (
            <div className="mt-3 p-2.5 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800 font-medium">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{uploadError}</span>
            </div>
          )}

          <div className="flex items-center justify-between mt-4">
            <button
              type="button"
              onClick={clearCanvas}
              disabled={isUploading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Bersihkan
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isUploading}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={!hasDrawn || isUploading}
                className={`flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-lg text-white transition-colors ${
                  hasDrawn && !isUploading
                    ? 'bg-blue-600 hover:bg-blue-700 shadow-sm cursor-pointer'
                    : 'bg-slate-300 cursor-not-allowed'
                }`}
              >
                {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{isUploading ? 'Mengunggah...' : 'Gunakan Tanda Tangan'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
