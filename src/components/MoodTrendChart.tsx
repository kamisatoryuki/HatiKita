import React, { useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { TrendingUp } from "lucide-react";
import { useThemeMode } from "../context/ThemeContext";
import {
  JournalEntry,
  MonthlyTrendPoint,
  DailyTrendPoint,
  MOOD_META,
  computeMonthlyTrend,
  computeDailyTrend,
} from "../types/journal";

interface MoodTrendChartProps {
  entries: JournalEntry[];
  onStartWriting?: () => void;
}

function getMoodLabelForAverage(score: number): { label: string; emoji: string } {
  const rounded = Math.max(1, Math.min(5, Math.round(score)));
  const meta = MOOD_META[rounded] || MOOD_META[3];
  return { label: meta.label, emoji: meta.emoji };
}

const MonthlyTooltip = ({ active, payload }: any) => {
  if (!active || !payload || !payload.length) return null;
  const point = payload[0].payload as MonthlyTrendPoint;
  const { label, emoji } = getMoodLabelForAverage(point.avgScore);

  return (
    <div className="bg-[#FCFBF7] dark:bg-[#242026] border border-[#D8D0C0] dark:border-[#3A3340] rounded-lg px-3.5 py-2.5 shadow-sm text-xs space-y-1">
      <div className="font-serif-diary font-semibold text-[#24201C] dark:text-[#EFE9DF]">{point.monthLabel}</div>
      <div className="flex items-center gap-1.5 text-[#3B342D] dark:text-[#DDD4C6]">
        <span>{emoji}</span>
        <span className="font-mono font-semibold tabular-nums text-[#1D3557] dark:text-[#8FB3E8]">
          {point.avgScore.toFixed(2)} / 5.00
        </span>
        <span className="text-[#9E9484] dark:text-[#6F6575]">·</span>
        <span>{label}</span>
      </div>
      <div className="text-[#6F665A] dark:text-[#9B9082] tabular-nums">
        {point.entryCount} lembar · Rentang {point.minScore}–{point.maxScore}
      </div>
    </div>
  );
};

const DailyTooltip = ({ active, payload }: any) => {
  if (!active || !payload || !payload.length) return null;
  const point = payload[0].payload as DailyTrendPoint;

  return (
    <div className="bg-[#FCFBF7] dark:bg-[#242026] border border-[#D8D0C0] dark:border-[#3A3340] rounded-lg px-3.5 py-2.5 shadow-sm text-xs space-y-1">
      <div className="font-mono font-semibold text-[#24201C] dark:text-[#EFE9DF]">{point.dateKey}</div>
      <div className="flex items-center gap-1.5 text-[#3B342D] dark:text-[#DDD4C6]">
        <span>{point.emoji}</span>
        <span className="font-mono font-semibold tabular-nums text-[#1D3557] dark:text-[#8FB3E8]">
          {point.score} / 5
        </span>
        <span className="text-[#9E9484] dark:text-[#6F6575]">·</span>
        <span>{point.label}</span>
      </div>
    </div>
  );
};

export const MoodTrendChart: React.FC<MoodTrendChartProps> = ({ entries, onStartWriting }) => {
  const [granularity, setGranularity] = useState<"monthly" | "recent">("monthly");
  const { isDark } = useThemeMode();

  const monthlyData = computeMonthlyTrend(entries);
  const dailyData = computeDailyTrend(entries);

  const hasData = granularity === "monthly" ? monthlyData.length > 0 : dailyData.length > 0;

  const chartColors = {
    grid: isDark ? "#2E2832" : "#E5DEC9",
    tick: isDark ? "#A89D8E" : "#6F665A",
    axis: isDark ? "#3B3440" : "#D8D0C0",
    refLine: isDark ? "#453D4B" : "#D0C7B5",
    line: isDark ? "#8FB3E8" : "#1D3557",
    dotBg: isDark ? "#1C191E" : "#FCFBF7",
    activeDotFill: isDark ? "#E29B63" : "#B5483A",
    activeDotHalo: isDark ? "#3D2B22" : "#F3D8D4",
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h3 className="font-serif-diary text-lg font-semibold text-[#24201C] dark:text-[#EFE9DF] flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#1D3557] dark:text-[#8FB3E8]" />
            <span>Grafik Perjalanan Suasana Hati</span>
          </h3>
          <p className="text-xs text-[#6F665A] dark:text-[#9B9082] mt-1">
            {granularity === "monthly"
              ? "Rata-rata skor suasana hati dari bulan ke bulan (skala 1–5)"
              : "Perubahan skor suasana hati pada 15 lembaran terbaru"}
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-[#EFE9DD] dark:bg-[#242026] rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setGranularity("monthly")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              granularity === "monthly"
                ? "bg-[#FCFBF7] dark:bg-[#352F3A] text-[#24201C] dark:text-[#EFE9DF] shadow-xs"
                : "text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
            }`}
          >
            Bulan ke Bulan
          </button>
          <button
            type="button"
            onClick={() => setGranularity("recent")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              granularity === "recent"
                ? "bg-[#FCFBF7] dark:bg-[#352F3A] text-[#24201C] dark:text-[#EFE9DF] shadow-xs"
                : "text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
            }`}
          >
            Catatan Terbaru
          </button>
        </div>
      </div>

      {!hasData ? (
        <div className="py-14 text-center border border-dashed border-[#D8D0C0] dark:border-[#3A3340] rounded-lg bg-[#F7F3EA]/60 dark:bg-[#242026]/60">
          <p className="font-serif-diary text-base text-[#3B342D] dark:text-[#DDD4C6]">
            Belum ada catatan di buku harianmu
          </p>
          <p className="text-xs text-[#6F665A] dark:text-[#9B9082] mt-1.5 max-w-sm mx-auto leading-relaxed">
            Grafik tren suasana hati bulan ke bulan akan tergambar otomatis setelah kamu menulis lembar pertamamu.
          </p>
          {onStartWriting && (
            <button
              type="button"
              onClick={onStartWriting}
              className="mt-4 px-4 py-2 bg-[#1D3557] hover:bg-[#152843] dark:bg-[#2E4A73] dark:hover:bg-[#395A8C] text-[#FCFBF7] text-xs font-medium rounded-lg transition-colors"
            >
              Mulai Menulis Lembar Pertama
            </button>
          )}
        </div>
      ) : (
        <div className="w-full h-72 pt-2">
          <ResponsiveContainer width="100%" height="100%">
            {granularity === "monthly" ? (
              <LineChart data={monthlyData} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
                <XAxis
                  dataKey="monthLabel"
                  tick={{ fontSize: 12, fill: chartColors.tick }}
                  axisLine={{ stroke: chartColors.axis }}
                  tickLine={false}
                  dy={8}
                />
                <YAxis
                  domain={[1, 5]}
                  ticks={[1, 2, 3, 4, 5]}
                  tick={{ fontSize: 12, fill: chartColors.tick, fontFamily: "JetBrains Mono, monospace" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<MonthlyTooltip />} />
                <ReferenceLine y={3} stroke={chartColors.refLine} strokeDasharray="4 4" />
                <Line
                  type="monotone"
                  dataKey="avgScore"
                  name="Rata-rata Mood"
                  stroke={chartColors.line}
                  strokeWidth={2.5}
                  dot={{ r: 4.5, fill: chartColors.line, stroke: chartColors.dotBg, strokeWidth: 2 }}
                  activeDot={{ r: 6.5, fill: chartColors.activeDotFill, stroke: chartColors.activeDotHalo, strokeWidth: 4 }}
                />
              </LineChart>
            ) : (
              <LineChart data={dailyData} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  tick={{ fontSize: 12, fill: chartColors.tick }}
                  axisLine={{ stroke: chartColors.axis }}
                  tickLine={false}
                  dy={8}
                />
                <YAxis
                  domain={[1, 5]}
                  ticks={[1, 2, 3, 4, 5]}
                  tick={{ fontSize: 12, fill: chartColors.tick, fontFamily: "JetBrains Mono, monospace" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<DailyTooltip />} />
                <ReferenceLine y={3} stroke={chartColors.refLine} strokeDasharray="4 4" />
                <Line
                  type="monotone"
                  dataKey="score"
                  name="Skor Mood"
                  stroke={chartColors.line}
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: chartColors.line, stroke: chartColors.dotBg, strokeWidth: 2 }}
                  activeDot={{ r: 6, fill: chartColors.activeDotFill, stroke: chartColors.activeDotHalo, strokeWidth: 4 }}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      )}

      <div className="pt-3 border-t border-[#EAE3D5] dark:border-[#2E2832] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6F665A] dark:text-[#9B9082]">
        <span>Skala: 1 (Sangat Sedih) · 3 (Netral) · 5 (Sangat Bahagia)</span>
        <span className="font-mono tabular-nums">
          {granularity === "monthly"
            ? `${monthlyData.length} bulan tercatat`
            : `${dailyData.length} lembar ditampilkan`}
        </span>
      </div>
    </section>
  );
};
