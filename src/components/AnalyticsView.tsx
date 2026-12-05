import React, { useState, useEffect } from "react";
import {
  Sparkles,
  Loader2,
  BarChart3,
  BookmarkPlus,
  BookmarkCheck,
  Activity,
  Moon,
  Zap,
  Flame,
} from "lucide-react";
import {
  JournalEntry,
  MOOD_CATEGORIES,
  MoodPatternSummary,
  PatternBucket,
  getMoodCategoryMeta,
  calculateWritingStreak,
  computeMonthlyTrend,
  computeTotalWords,
  computeLastMonthMoodStats,
} from "../types/journal";
import { MoodTrendChart } from "./MoodTrendChart";
import { apiFetch } from "../utils/apiClient";

interface AnalyticsViewProps {
  entries: JournalEntry[];
  onStartWriting: () => void;
}

const BucketList: React.FC<{
  title: string;
  icon: React.ReactNode;
  buckets: PatternBucket[];
}> = ({ title, icon, buckets }) => {
  const hasAny = buckets.some((b) => b.count > 0);
  return (
    <div className="space-y-3 p-4 rounded-lg bg-[#FAF7F0] dark:bg-[#242026] border border-[#E4DCCB] dark:border-[#342D39]">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#24201C] dark:text-[#EFE9DF]">
        {icon}
        <span>{title}</span>
      </div>
      {!hasAny ? (
        <p className="text-[11px] text-[#8E8477] dark:text-[#9B9082]">
          Belum ada data skala untuk kategori ini.
        </p>
      ) : (
        <div className="space-y-2.5">
          {buckets.map((b) => {
            const pct = b.count > 0 ? Math.min(100, Math.max(8, (b.avg_mood / 5) * 100)) : 0;
            return (
              <div key={b.bucket} className={`space-y-1 ${b.count === 0 ? "opacity-50" : ""}`}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#4F473E] dark:text-[#C8BEB0]">{b.bucket}</span>
                  <span className="font-mono tabular-nums text-[#24201C] dark:text-[#EFE9DF]">
                    {b.count > 0 ? `${b.avg_mood.toFixed(2)} / 5 (${b.count})` : "—"}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#EAE3D5] dark:bg-[#2F2935] overflow-hidden">
                  <div
                    className="h-full bg-[#1D3557] dark:bg-[#6E9CE0] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ entries, onStartWriting }) => {
  const [summary, setSummary] = useState<string>("");
  const [summaryMeta, setSummaryMeta] = useState<{
    model_name: string | null;
    period_start: string | null;
    period_end: string | null;
  } | null>(null);
  const [loadingSummary, setLoadingSummary] = useState<boolean>(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [savingSummaryInsight, setSavingSummaryInsight] = useState<boolean>(false);
  const [summaryInsightSaved, setSummaryInsightSaved] = useState<boolean>(false);

  // Mood Pattern Insights state
  const [patterns, setPatterns] = useState<MoodPatternSummary | null>(null);
  const [loadingPatterns, setLoadingPatterns] = useState<boolean>(true);
  const [patternError, setPatternError] = useState<string | null>(null);

  const [patternAiText, setPatternAiText] = useState<string>("");
  const [patternAiMeta, setPatternAiMeta] = useState<{
    model_name: string | null;
    period_start: string | null;
    period_end: string | null;
  } | null>(null);
  const [loadingPatternAi, setLoadingPatternAi] = useState<boolean>(false);
  const [patternAiError, setPatternAiError] = useState<string | null>(null);
  const [savingPatternInsight, setSavingPatternInsight] = useState<boolean>(false);
  const [patternInsightSaved, setPatternInsightSaved] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    const loadPatterns = async () => {
      setLoadingPatterns(true);
      setPatternError(null);
      try {
        const res = await apiFetch("/api/analytics/mood-patterns");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal memuat analisis pola suasana hati.");
        if (!cancelled) setPatterns(data);
      } catch (err: any) {
        if (!cancelled) setPatternError(err.message || "Gagal memuat pola suasana hati.");
      } finally {
        if (!cancelled) setLoadingPatterns(false);
      }
    };
    loadPatterns();
    return () => {
      cancelled = true;
    };
  }, [entries.length]);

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
    setSummaryInsightSaved(false);
    try {
      const res = await apiFetch("/api/ai/monthly-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membuat ringkasan AI.");
      setSummary(data.summary);
      setSummaryMeta({
        model_name: data.model_name || null,
        period_start: data.period_start || null,
        period_end: data.period_end || null,
      });
    } catch (err: any) {
      setSummaryError(err.message || "Terjadi kendala saat menganalisis pola emosi.");
    } finally {
      setLoadingSummary(false);
    }
  };

  const handleSaveMonthlyInsight = async () => {
    if (!summary.trim() || summaryInsightSaved) return;
    setSavingSummaryInsight(true);
    setSummaryError(null);
    try {
      const res = await apiFetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          insight_type: "monthly_summary",
          period_start: summaryMeta?.period_start || null,
          period_end: summaryMeta?.period_end || null,
          content: summary,
          model_name: summaryMeta?.model_name || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan insight.");
      setSummaryInsightSaved(true);
    } catch (err: any) {
      setSummaryError(err.message || "Gagal menyimpan insight ke database.");
    } finally {
      setSavingSummaryInsight(false);
    }
  };

  const handleGeneratePatternAi = async () => {
    if (entries.length === 0) return;
    setLoadingPatternAi(true);
    setPatternAiError(null);
    setPatternInsightSaved(false);
    try {
      const res = await apiFetch("/api/ai/pattern-insight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menganalisis pola suasana hati.");
      setPatternAiText(data.content);
      setPatternAiMeta({
        model_name: data.model_name || null,
        period_start: data.period_start || null,
        period_end: data.period_end || null,
      });
    } catch (err: any) {
      setPatternAiError(err.message || "Terjadi kendala saat menganalisis pola.");
    } finally {
      setLoadingPatternAi(false);
    }
  };

  const handleSavePatternInsight = async () => {
    if (!patternAiText.trim() || patternInsightSaved) return;
    setSavingPatternInsight(true);
    setPatternAiError(null);
    try {
      const res = await apiFetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          insight_type: "pattern_insight",
          period_start: patternAiMeta?.period_start || null,
          period_end: patternAiMeta?.period_end || null,
          content: patternAiText,
          model_name: patternAiMeta?.model_name || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan insight pola.");
      setPatternInsightSaved(true);
    } catch (err: any) {
      setPatternAiError(err.message || "Gagal menyimpan insight pola.");
    } finally {
      setSavingPatternInsight(false);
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
            <div className="space-y-3 pt-3 border-t border-[#EAE3D5] dark:border-[#2E2832]">
              <div className="text-sm text-[#3B342D] dark:text-[#DDD4C6] dark:tracking-[0.005em] leading-relaxed whitespace-pre-wrap">
                {summary}
              </div>
              <div className="flex items-center justify-between gap-2 pt-2">
                <span className="text-[11px] text-[#8E8477] dark:text-[#9B9082]">
                  Bukan diagnosis medis — hanya cermin refleksi pribadi.
                </span>
                <button
                  type="button"
                  onClick={handleSaveMonthlyInsight}
                  disabled={savingSummaryInsight || summaryInsightSaved}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    summaryInsightSaved
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300"
                      : "border border-[#D4CBBA] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] hover:bg-[#EFE9DD] dark:hover:bg-[#2E2834] text-[#24201C] dark:text-[#EFE9DF]"
                  }`}
                >
                  {savingSummaryInsight ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : summaryInsightSaved ? (
                    <BookmarkCheck className="w-3.5 h-3.5" />
                  ) : (
                    <BookmarkPlus className="w-3.5 h-3.5" />
                  )}
                  <span>{summaryInsightSaved ? "Tersimpan di Insight" : "Simpan Insight"}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center border border-dashed border-[#D8D0C0] dark:border-[#3A3340] rounded-lg bg-[#F7F3EA]/60 dark:bg-[#242026]/60">
              <p className="text-xs text-[#6F665A] dark:text-[#9B9082] max-w-xs mx-auto leading-relaxed">
                {entries.length === 0
                  ? "Tulis minimal satu lembar catatan terlebih dahulu agar AI dapat merangkum pola emosimu."
                  : 'Klik "Buat Ringkasan" untuk melihat pola perubahan suasana hati dan saran perawatan diri.'}
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Mood Pattern Insights (Context vs Mood Correlation) */}
      <section className="pt-8 border-t border-[#EAE3D5] dark:border-[#2E2832] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-serif-diary text-lg font-semibold text-[#24201C] dark:text-[#EFE9DF] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#1D3557] dark:text-[#8FB3E8]" />
              <span>Mood Pattern Insights · Konteks &amp; Kebiasaan</span>
            </h3>
            <p className="text-xs text-[#6F665A] dark:text-[#9B9082] mt-1">
              Melihat bagaimana kualitas tidur, energi, tingkat stres, dan aktivitas sehari-hari beriringan dengan rata-rata suasana hatimu.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGeneratePatternAi}
            disabled={loadingPatternAi || entries.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1D3557] hover:bg-[#152843] dark:bg-[#2E4A73] dark:hover:bg-[#395A8C] text-[#FCFBF7] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 self-start sm:self-auto"
          >
            {loadingPatternAi ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Menganalisis...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Analisis Pola AI</span>
              </>
            )}
          </button>
        </div>

        {patternError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
            {patternError}
          </div>
        )}

        {loadingPatterns ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-36 rounded-lg bg-[#F5F0E6] dark:bg-[#242026] animate-pulse"
              />
            ))}
          </div>
        ) : patterns && patterns.entries_with_context === 0 && patterns.by_activity.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-[#D8D0C0] dark:border-[#3A3340] rounded-lg bg-[#F7F3EA]/60 dark:bg-[#242026]/60 space-y-2 px-4">
            <p className="font-serif-diary text-base text-[#3B342D] dark:text-[#DDD4C6]">
              Belum ada data Life Context Tracker
            </p>
            <p className="text-xs text-[#6F665A] dark:text-[#9B9082] max-w-md mx-auto leading-relaxed">
              Isi skala tidur, energi, stres, dan aktivitas di Langkah 1 saat menulis catatan harian agar pola suasana hatimu mulai terbaca di sini.
            </p>
          </div>
        ) : patterns ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <BucketList
                title="Kualitas Tidur vs Mood"
                icon={<Moon className="w-3.5 h-3.5 text-[#1D3557] dark:text-[#8FB3E8]" />}
                buckets={patterns.by_sleep}
              />
              <BucketList
                title="Tingkat Energi vs Mood"
                icon={<Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />}
                buckets={patterns.by_energy}
              />
              <BucketList
                title="Tingkat Stres vs Mood"
                icon={<Flame className="w-3.5 h-3.5 text-[#B5483A] dark:text-[#E29B63]" />}
                buckets={patterns.by_stress}
              />
            </div>

            {patterns.by_activity.length > 0 && (
              <div className="p-4 rounded-lg bg-[#FAF7F0] dark:bg-[#242026] border border-[#E4DCCB] dark:border-[#342D39] space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#24201C] dark:text-[#EFE9DF]">
                    Aktivitas &amp; Rata-Rata Suasana Hati
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[#7D7366] dark:text-[#9B9082]">
                    {patterns.entries_with_context} catatan berkonteks · {patterns.gratitude_count} item syukur
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2.5">
                  {patterns.by_activity.map((item) => (
                    <div
                      key={item.activity}
                      className="flex items-center justify-between text-xs py-1 border-b border-[#EAE3D5] dark:border-[#2F2935]"
                    >
                      <span className="text-[#3B342D] dark:text-[#DDD4C6] truncate pr-2">
                        {item.activity}
                      </span>
                      <span className="font-mono tabular-nums text-[#1D3557] dark:text-[#8FB3E8] shrink-0">
                        {item.avg_mood.toFixed(2)}/5 ({item.count})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}

        {patternAiError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
            {patternAiError}
          </div>
        )}

        {patternAiText && (
          <div className="p-5 rounded-lg bg-[#FAF7F0] dark:bg-[#242026] border border-[#DED6C6] dark:border-[#3A3340] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-semibold text-[#24201C] dark:text-[#EFE9DF] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#B5483A] dark:text-[#E29B63]" />
                <span>Insight Pola Kebiasaan &amp; Emosi</span>
              </div>
              <button
                type="button"
                onClick={handleSavePatternInsight}
                disabled={savingPatternInsight || patternInsightSaved}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  patternInsightSaved
                    ? "bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300"
                    : "border border-[#D4CBBA] dark:border-[#3A3340] bg-[#FCFBF7] dark:bg-[#1E1A20] hover:bg-[#EFE9DD] dark:hover:bg-[#2E2834] text-[#24201C] dark:text-[#EFE9DF]"
                }`}
              >
                {savingPatternInsight ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : patternInsightSaved ? (
                  <BookmarkCheck className="w-3.5 h-3.5" />
                ) : (
                  <BookmarkPlus className="w-3.5 h-3.5" />
                )}
                <span>{patternInsightSaved ? "Tersimpan di Insight" : "Simpan Insight"}</span>
              </button>
            </div>
            <p className="text-sm text-[#3B342D] dark:text-[#DDD4C6] leading-relaxed whitespace-pre-wrap">
              {patternAiText}
            </p>
            <p className="text-[11px] text-[#8E8477] dark:text-[#9B9082]">
              Catatan reflektif ini bersifat pendukung kesadaran diri dan bukan diagnosis klinis atau medis.
            </p>
          </div>
        )}
      </section>
    </div>
  );
};
