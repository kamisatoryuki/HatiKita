import React, { useState } from "react";
import { Download, X, FileText, Braces, Table2, Loader2 } from "lucide-react";
import { apiFetch } from "../utils/apiClient";
import {
  ExportBundle,
  exportBundleToCsv,
  exportBundleToJson,
  exportBundleToPdf,
} from "../utils/exportJournals";

interface ExportModalProps {
  onClose: () => void;
}

type ExportFormat = "pdf" | "json" | "csv";

export const ExportModal: React.FC<ExportModalProps> = ({ onClose }) => {
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [pinnedOnly, setPinnedOnly] = useState<boolean>(false);
  const [includeContext, setIncludeContext] = useState<boolean>(true);
  const [includeGratitude, setIncludeGratitude] = useState<boolean>(true);
  const [includeMilestones, setIncludeMilestones] = useState<boolean>(true);
  const [includeInsights, setIncludeInsights] = useState<boolean>(false);

  const [exporting, setExporting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (startDate && endDate && endDate < startDate) {
      setError("Tanggal akhir tidak boleh lebih awal dari tanggal mulai.");
      return;
    }

    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      if (pinnedOnly) params.set("pinnedOnly", "true");
      params.set("includeContext", String(includeContext));
      params.set("includeGratitude", String(includeGratitude));
      params.set("includeMilestones", String(includeMilestones));
      params.set("includeInsights", String(includeInsights));

      const res = await apiFetch(`/api/export?${params.toString()}`);
      const bundle = (await res.json()) as ExportBundle & { error?: string };
      if (!res.ok) {
        throw new Error(bundle.error || "Gagal menyiapkan data ekspor.");
      }

      if (format === "pdf") {
        exportBundleToPdf(bundle);
      } else if (format === "json") {
        exportBundleToJson(bundle);
      } else {
        exportBundleToCsv(bundle);
      }
      onClose();
    } catch (err: any) {
      setError(err.message || "Terjadi kendala saat mengekspor data.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-[#24201C]/45 dark:bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-[#FCFBF7] dark:bg-[#1E1A20] border border-[#D8D0C0] dark:border-[#3A3340] rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#EAE3D5] dark:border-[#2E2832]">
          <div>
            <h3 className="font-serif-diary text-lg font-semibold text-[#24201C] dark:text-[#EFE9DF] flex items-center gap-2">
              <Download className="w-4 h-4 text-[#1D3557] dark:text-[#8FB3E8]" />
              <span>Ekspor Arsip Buku Harian</span>
            </h3>
            <p className="text-xs text-[#6F665A] dark:text-[#9B9082] mt-0.5">
              Pilih format berkas, rentang tanggal, serta data pelengkap yang ingin disertakan.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog ekspor"
            className="p-1.5 rounded-lg text-[#8E8477] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF] hover:bg-[#EFE9DD] dark:hover:bg-[#2A252E]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleExport} className="space-y-5">
          {/* Format Selection */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#3B342D] dark:text-[#DDD4C6]">
              Format Berkas
            </span>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  { id: "pdf", label: "PDF Buku", desc: "Siap baca & cetak", Icon: FileText },
                  { id: "json", label: "JSON Utuh", desc: "Data relasional", Icon: Braces },
                  { id: "csv", label: "CSV Tabel", desc: "Spreadsheet", Icon: Table2 },
                ] as const
              ).map(({ id, label, desc, Icon }) => {
                const active = format === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFormat(id)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      active
                        ? "bg-[#1D3557] dark:bg-[#2E4A73] border-[#1D3557] dark:border-[#2E4A73] text-[#FCFBF7]"
                        : "bg-[#FAF7F0] dark:bg-[#242026] border-[#DED6C6] dark:border-[#3A3340] text-[#24201C] dark:text-[#EFE9DF] hover:bg-[#EFE9DD] dark:hover:bg-[#2E2834]"
                    }`}
                  >
                    <Icon className="w-4 h-4 mb-1.5" />
                    <div className="text-xs font-semibold">{label}</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        active ? "text-[#FCFBF7]/80" : "text-[#7D7366] dark:text-[#9B9082]"
                      }`}
                    >
                      {desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date Range Filter */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#3B342D] dark:text-[#DDD4C6]">
              Rentang Tanggal (kosongkan untuk semua catatan)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#7D7366] dark:text-[#9B9082] mb-1">
                  Dari Tanggal
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-xs font-mono text-[#24201C] dark:text-[#EFE9DF]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#7D7366] dark:text-[#9B9082] mb-1">
                  Sampai Tanggal
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-xs font-mono text-[#24201C] dark:text-[#EFE9DF]"
                />
              </div>
            </div>
          </div>

          {/* Data Scope Options */}
          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-[#3B342D] dark:text-[#DDD4C6]">
              Sertakan Data Terkait
            </span>
            <div className="space-y-2 text-xs text-[#4F473E] dark:text-[#C8BEB0]">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinnedOnly}
                  onChange={(e) => setPinnedOnly(e.target.checked)}
                  className="accent-[#1D3557]"
                />
                <span>Hanya ekspor catatan yang disematkan (Pinned)</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeContext}
                  onChange={(e) => setIncludeContext(e.target.checked)}
                  className="accent-[#1D3557]"
                />
                <span>Konteks Harian (tidur, energi, stres, aktivitas)</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeGratitude}
                  onChange={(e) => setIncludeGratitude(e.target.checked)}
                  className="accent-[#1D3557]"
                />
                <span>Daftar Hal yang Disyukuri (Gratitude Journal)</span>
              </label>
              {format !== "csv" && (
                <>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeMilestones}
                      onChange={(e) => setIncludeMilestones(e.target.checked)}
                      className="accent-[#1D3557]"
                    />
                    <span>Pencapaian Pribadi (Personal Milestones)</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeInsights}
                      onChange={(e) => setIncludeInsights(e.target.checked)}
                      className="accent-[#1D3557]"
                    />
                    <span>Insight AI yang Tersimpan</span>
                  </label>
                </>
              )}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EAE3D5] dark:border-[#2E2832]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#DED6C6] dark:border-[#3A3340] text-xs font-medium text-[#5E5549] dark:text-[#C8BEB0] hover:bg-[#EFE9DD] dark:hover:bg-[#2A252E]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D3557] hover:bg-[#152843] dark:bg-[#2E4A73] dark:hover:bg-[#395A8C] text-[#FCFBF7] text-xs font-medium transition-colors disabled:opacity-50"
            >
              {exporting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyiapkan...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh {format.toUpperCase()}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
