import React, { useState } from "react";
import { Sparkles, Loader2, BarChart3 } from "lucide-react";
import {
  JournalEntry,
  MOOD_CATEGORIES,
  getMoodCategoryMeta,
  calculateWritingStreak,
  computeMonthlyTrend,
  computeTotalWords,
  computeLastMonthMoodStats,
} from "../types/journal";
import { MoodTrendChart } from "./MoodTrendChart";

interface AnalyticsViewProps {
  entries: JournalEntry[];
  onStartWriting: () => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ entries, onStartWriting }) => {
  const [summary, setSummary] = useState<string>("");
  const [loadingSummary, setLoadingSummary] = useState<boolean>(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const totalEntries = entries.length;
  const totalWords = computeTotalWords(entries);
  const lastMonthStats = computeLastMonthMoodStats(entries);
  const streak = calculateWritingStreak(entries);
  const monthlyPoints = computeMonthlyTrend(entries);
  const bestMonth =
    monthlyPoints.length > 0
      ? [...monthlyPoints].sort((a, b) => b.avgScore - a.avgScore)[0]
      : null;

  const moodCounts = MOOD_CATEGORIES.reduce((acc, cat) => {
    acc[cat.label] = 0;
    return acc;
  }, {} as Record<string, number>);

  for (const entry of entries) {
    const meta = getMoodCategoryMeta(entry.mood_label, entry.mood_score);
    moodCounts[meta.label] = (moodCounts[meta.label] || 0) + 1;
  }

  const handleGenerateSummary = async () => {
    if (entries.length === 0) return;
    setLoadingSummary(true);
    setSummaryError(null);
    try {
      const res = await fetch("/api/ai/monthly-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membuat ringkasan AI.");
      setSummary(data.summary);
    } catch (err: any) {
      setSummaryError(err.message || "Terjadi kendala saat menganalisis pola emosi.");
    } finally {
      setLoadingSummary(false);
    }
  };

  return (
    <div className="p-6 sm:p-10 space-y-8">
      {/* Editorial KPI Ledger Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAE3D5] dark:divide-[#2E2832] border-y border-[#EAE3D5] dark:border-[#2E2832] py-5">
        <div className="px-4 py-2 first:pl-0">
          <div className="text-xs text-[#6F665A] dark:text-[#9B9082]">Total Kata Ditulis</div>
          <div className="font-serif-diary text-2xl font-semibold text-[#24201C] dark:text-[#EFE9DF] font-mono tabular-nums mt-1">
            {totalWords.toLocaleString("id-ID")}
          </div>
          <div className="text-[11px] text-[#8E8477] dark:text-[#7E7382] font-mono tabular-nums mt-0.5">
            Dari {totalEntries} lembar catatan
          </div>
        </div>

        <div className="px-4 py-2">
          <div className="text-xs text-[#6F665A] dark:text-[#9B9082]">Mood 1 Bulan Terakhir</div>
          <div className="font-serif-diary text-2xl font-semibold text-[#1D3557] dark:text-[#8FB3E8] font-mono tabular-nums mt-1">
            {lastMonthStats.avgScore !== null ? (
              <>
                {lastMonthStats.emoji} {lastMonthStats.avgScore.toFixed(2)}{" "}
                <span className="text-sm font-normal text-[#8E8477] dark:text-[#7E7382]">/ 5</span>
              </>
            ) : (
              "—"
            )}
          </div>
          <div className="text-[11px] text-[#8E8477] dark:text-[#7E7382] mt-0.5 truncate">
            {lastMonthStats.count > 0
              ? `${lastMonthStats.label} · ${lastMonthStats.count} catatan`
              : "Belum ada data 30 hari terakhir"}
          </div>
        </div>

        <div className="px-4 py-2">
          <div className="text-xs text-[#6F665A] dark:text-[#9B9082]">Konsistensi Menulis</div>
          <div className="font-serif-diary text-2xl font-semibold text-[#24201C] dark:text-[#EFE9DF] font-mono tabular-nums mt-1">
            {streak} <span className="text-sm font-normal text-[#6F665A] dark:text-[#9B9082]">hari</span>
          </div>
          <div className="text-[11px] text-[#8E8477] dark:text-[#7E7382] mt-0.5">Rangkaian beruntun</div>
        </div>

        <div className="px-4 py-2">
          <div className="text-xs text-[#6F665A] dark:text-[#9B9082]">Bulan Paling Tenang</div>
          <div className="font-serif-diary text-xl font-semibold text-[#24201C] dark:text-[#EFE9DF] mt-1 truncate">
            {bestMonth ? bestMonth.monthLabel : "—"}
          </div>
          <div className="text-[11px] text-[#8E8477] dark:text-[#7E7382] font-mono tabular-nums mt-0.5">
            {bestMonth ? `Rata-rata ${bestMonth.avgScore.toFixed(2)}` : "Belum ada data"}
          </div>
        </div>
      </div>

      {/* Primary Chart */}
      <MoodTrendChart entries={entries} onStartWriting={onStartWriting} />

      {/* Two-Page Spread Lower Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6 border-t border-[#EAE3D5] dark:border-[#2E2832] items-start">
        <section className="lg:col-span-6 space-y-5">
          <h3 className="font-serif-diary text-lg font-semibold text-[#24201C] dark:text-[#EFE9DF] flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#1D3557] dark:text-[#8FB3E8]" />
            <span>Distribusi Kategori Perasaan</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5">
            {MOOD_CATEGORIES.map((meta) => {
              const count = moodCounts[meta.label] || 0;
              const percentage = totalEntries > 0 ? (count / totalEntries) * 100 : 0;
              return (
                <div
                  key={meta.label}
                  className={`space-y-1.5 transition-opacity ${count === 0 ? "opacity-55" : ""}`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#3B342D] dark:text-[#DDD4C6] flex items-center gap-1.5 truncate">
                      <span>{meta.emoji}</span>
                      <span className="truncate">{meta.label}</span>
                    </span>
                    <span className="text-[#6F665A] dark:text-[#9B9082] font-mono tabular-nums text-[11px] shrink-0">
                      {count} · {percentage.toFixed(0)}%
                    </span>
                  </div>
                  <div className="w-full bg-[#EFE9DD] dark:bg-[#2A252E] h-1.5 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${meta.barColor}`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-6 space-y-4 lg:pl-6 lg:border-l lg:border-[#EAE3D5] dark:lg:border-[#2E2832]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="font-serif-diary text-lg font-semibold text-[#24201C] dark:text-[#EFE9DF] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#B5483A] dark:text-[#E29B63]" />
                <span>Catatan Refleksi Pola Emosi</span>
              </h3>
              <p className="text-xs text-[#6F665A] dark:text-[#9B9082] mt-1">
                Ringkasan hangat dari AI mengenai perjalanan perasaanmu di buku ini.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateSummary}
              disabled={loadingSummary || entries.length === 0}
              className="px-3.5 py-2 bg-[#1D3557] hover:bg-[#152843] dark:bg-[#2E4A73] dark:hover:bg-[#395A8C] text-[#FCFBF7] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 flex items-center gap-1.5"
            >
              {loadingSummary ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menulis...</span>
                </>
              ) : (
                <span>Buat Ringkasan</span>
              )}
            </button>
          </div>

          {summaryError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
              {summaryError}
            </div>
          )}

          {summary ? (
            <div className="text-sm text-[#3B342D] dark:text-[#DDD4C6] dark:tracking-[0.005em] leading-relaxed whitespace-pre-wrap pt-3 border-t border-[#EAE3D5] dark:border-[#2E2832]">
              {summary}
            </div>
          ) : (
            <div className="py-10 text-center border border-dashed border-[#D8D0C0] dark:border-[#3A3340] rounded-lg bg-[#F7F3EA]/60 dark:bg-[#242026]/60">
              <p className="text-xs text-[#6F665A] dark:text-[#9B9082] max-w-xs mx-auto leading-relaxed">
                {entries.length === 0
                  ? "Tulis minimal satu lembar catatan terlebih dahulu agar AI dapat merangkum pola emosimu."
                  : "Klik \"Buat Ringkasan\" untuk melihat pola perubahan suasana hati dan saran perawatan diri."}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
