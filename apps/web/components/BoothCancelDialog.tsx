'use client';

import React, { useRef } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { AlertCircle, ArrowLeft, Trash2 } from 'lucide-react';
import { useLanguage } from './LanguageProvider';

interface BoothCancelDialogProps {
  isOpen: boolean;
  onKeepShooting: () => void;
  onConfirmCancel: () => void;
}

export default function BoothCancelDialog({
  isOpen,
  onKeepShooting,
  onConfirmCancel,
}: BoothCancelDialogProps) {
  const { t } = useLanguage();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(isOpen, dialogRef, onKeepShooting);

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#223751]/80 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="cancel-dialog-title"
      aria-describedby="cancel-dialog-desc"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-[#D8D4CB] text-[#171714]">
        <div className="flex items-start gap-4">
          <div className="rounded-full bg-red-50 p-3 text-red-600 border border-red-100 flex-shrink-0">
            <AlertCircle size={28} />
          </div>
          <div className="space-y-1">
            <h3 id="cancel-dialog-title" className="text-xl font-bold tracking-tight text-[#223751]">
              {t("Batalkan sesi foto?")}
            </h3>
            <p id="cancel-dialog-desc" className="text-sm text-[#5076AE] leading-relaxed">
              {t("Apakah Anda yakin ingin mengakhiri sesi ini? Semua foto dan klip video yang baru saja diambil akan dibatalkan dan tidak disimpan.")}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button
            type="button"
            onClick={onKeepShooting}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#BACFE6] bg-[#F3F7FC] px-4 py-2.5 text-sm font-semibold text-[#223751] hover:bg-[#DDEAF8] transition-colors focus:outline-none focus:ring-2 focus:ring-[#5076AE]"
          >
            <ArrowLeft size={16} />
            {t("Tetap lanjutkan foto")}
          </button>
          <button
            type="button"
            onClick={onConfirmCancel}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-red-700 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500"
          >
            <Trash2 size={16} />
            {t("Ya, batalkan sesi")}
          </button>
        </div>
      </div>
    </div>
  );
}

