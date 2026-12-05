import React, { useState } from "react";
import {
  Database,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
} from "lucide-react";
import { DbStatus } from "../types/journal";

interface DatabaseViewProps {
  dbStatus: DbStatus | null;
  onRefresh: () => void;
}

export const DatabaseView: React.FC<DatabaseViewProps> = ({ dbStatus, onRefresh }) => {
  const [copiedSql, setCopiedSql] = useState(false);

  const handleCopySql = () => {
    if (!dbStatus?.sqlCode) return;
    navigator.clipboard.writeText(dbStatus.sqlCode);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  return (
    <div className="p-6 sm:p-10 space-y-8">
      {/* Status & Endpoint Section */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-[#EFE9DD] dark:bg-[#2A252E] text-[#1D3557] dark:text-[#8FB3E8] rounded-lg shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif-diary text-lg font-semibold text-[#24201C] dark:text-[#EFE9DF]">
                Integrasi Neon DB (PostgreSQL & Data API REST)
              </h2>
              <p className="text-xs text-[#6F665A] dark:text-[#9B9082] mt-0.5">
                Tabel tunggal berisi tanggal, isi jurnal, dan skor suasana hati pengguna.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#EFE9DD] hover:bg-[#E4DCCB] dark:bg-[#2A252E] dark:hover:bg-[#352F3A] text-[#24201C] dark:text-[#EFE9DF] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Periksa Koneksi</span>
          </button>
        </div>

        {dbStatus && (
          <div
            className={`p-4 rounded-lg border flex items-start gap-3 text-sm ${
              dbStatus.connected
                ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-950 dark:text-emerald-200"
                : "bg-[#F7F3EA] dark:bg-[#242026] border-[#D8D0C0] dark:border-[#3A3340] text-[#3B342D] dark:text-[#DDD4C6]"
            }`}
          >
            {dbStatus.connected ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-[#B5483A] dark:text-[#E29B63] mt-0.5 shrink-0" />
            )}
            <div className="space-y-1.5 min-w-0">
              <div className="font-semibold text-sm">
                {dbStatus.connected
                  ? dbStatus.mode === "rest"
                    ? "Terhubung ke Neon Data API (REST)"
                    : "Terhubung ke Neon PostgreSQL"
                  : "Menggunakan Penyimpanan localStorage Browser"}
              </div>
              <p className="text-xs opacity-90 leading-relaxed">
                {dbStatus.connected
                  ? dbStatus.message
                  : "Neon DB belum terhubung (memerlukan token/kredensial di Secrets), sehingga seluruh catatan diary, foto, dan skor mood Anda disimpan otomatis secara lokal di browser (localStorage)."}
              </p>
              {dbStatus.restEndpoint && (
                <div className="pt-1 text-xs font-mono text-[#1D3557] dark:text-[#8FB3E8] break-all">
                  Endpoint REST: {dbStatus.restEndpoint}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SQL Code Block */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#24201C] dark:text-[#EFE9DF]">
              Kode SQL Pembuatan Tabel (Neon SQL Editor)
            </h3>
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#EFE9DD] hover:bg-[#E4DCCB] dark:bg-[#2A252E] dark:hover:bg-[#352F3A] text-[#24201C] dark:text-[#EFE9DF] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              {copiedSql ? (
                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedSql ? "Disalin" : "Salin SQL"}</span>
            </button>
          </div>

          <div className="bg-[#231F1B] dark:bg-[#131115] border border-transparent dark:border-[#2E2832] text-[#F5EFE6] p-4 rounded-lg font-mono text-xs overflow-x-auto leading-relaxed">
            <pre>{dbStatus?.sqlCode}</pre>
          </div>
        </div>
      </section>

      {/* Schema Structure */}
      <section className="space-y-4 pt-6 border-t border-[#EAE3D5] dark:border-[#2E2832]">
        <h3 className="font-serif-diary text-base font-semibold text-[#24201C] dark:text-[#EFE9DF]">
          Struktur Tabel Tunggal
        </h3>
        <p className="text-xs text-[#6F665A] dark:text-[#9B9082]">
          Tabel <code className="font-mono text-[#24201C] dark:text-[#EFE9DF]">journal_entries</code> menyimpan tiga kolom utama:
        </p>
        <div className="divide-y divide-[#EAE3D5] dark:divide-[#2E2832] border-y border-[#EAE3D5] dark:border-[#2E2832] text-sm">
          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <div className="font-mono text-xs font-semibold text-[#24201C] dark:text-[#EFE9DF]">entry_date</div>
              <div className="text-xs text-[#6F665A] dark:text-[#9B9082]">Tanggal catatan buku harian</div>
            </div>
            <span className="font-mono text-xs text-[#6F665A] dark:text-[#9B9082]">DATE NOT NULL</span>
          </div>
          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <div className="font-mono text-xs font-semibold text-[#24201C] dark:text-[#EFE9DF]">journal_content</div>
              <div className="text-xs text-[#6F665A] dark:text-[#9B9082]">Isi curahan hati pribadi</div>
            </div>
            <span className="font-mono text-xs text-[#6F665A] dark:text-[#9B9082]">TEXT NOT NULL</span>
          </div>
          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <div className="font-mono text-xs font-semibold text-[#24201C] dark:text-[#EFE9DF]">mood_score</div>
              <div className="text-xs text-[#6F665A] dark:text-[#9B9082]">Skor suasana hati hasil analisis AI (1–5)</div>
            </div>
            <span className="font-mono text-xs text-[#6F665A] dark:text-[#9B9082]">INT NOT NULL</span>
          </div>
        </div>
      </section>
    </div>
  );
};
