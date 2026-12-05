import React, { useState, useEffect, useMemo } from "react";
import { History, RefreshCw, Sparkles, Pin } from "lucide-react";
import {
  JournalEntry,
  formatDiaryLongDate,
  getMoodCategoryMeta,
} from "../types/journal";
import { extractPlainText } from "../utils/safeDiaryContent";
import { apiFetch } from "../utils/apiClient";

interface MemoryFlashbackProps {
  entries: JournalEntry[];
  onReflect: (entry: JournalEntry) => void;
}

export const MemoryFlashback: React.FC<MemoryFlashbackProps> = ({ entries, onReflect }) => {
  const [shuffleIndex, setShuffleIndex] = useState(0);
  const [exactYearMatches, setExactYearMatches] = useState<JournalEntry[]>([]);
  const [sameDayFallback, setSameDayFallback] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(today.getDate()).padStart(2, "0")}`;
  const [todayYear, todayMonth, todayDay] = todayStr.split("-").map(Number);

  useEffect(() => {
    let cancelled = false;
    const loadOnThisDay = async () => {
      setLoading(true);
      try {
        const res = await apiFetch(`/api/journals/on-this-day?date=${todayStr}`);
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) {
            setExactYearMatches(Array.isArray(data.exact_years) ? data.exact_years : []);
            setSameDayFallback(
              Array.isArray(data.same_day_other_months) ? data.same_day_other_months : []
            );
          }
        }
      } catch {
        // Fallback computed from entries prop below
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadOnThisDay();
    return () => {
      cancelled = true;
    };
  }, [todayStr, entries.length]);

  const { poolEntries, isExactYear } = useMemo(() => {
    if (exactYearMatches.length > 0) {
      return { poolEntries: exactYearMatches, isExactYear: true };
    }
    if (sameDayFallback.length > 0) {
      return { poolEntries: sameDayFallback, isExactYear: false };
    }

    // Local fallback from entries prop
    const localExact = entries.filter((e) => {
      const [ey, em, ed] = (e.entry_date || "").split("-").map(Number);
      return em === todayMonth && ed === todayDay && ey < todayYear;
    });
    if (localExact.length > 0) {
      return { poolEntries: localExact, isExactYear: true };
    }
    const localSameDay = entries.filter((e) => {
      const [, , ed] = (e.entry_date || "").split("-").map(Number);
      return ed === todayDay && e.entry_date < todayStr;
    });
    if (localSameDay.length > 0) {
      return { poolEntries: localSameDay, isExactYear: false };
    }
    return {
      poolEntries: entries.filter((e) => e.entry_date < todayStr).slice(0, 8),
      isExactYear: false,
    };
  }, [exactYearMatches, sameDayFallback, entries, todayMonth, todayDay, todayYear, todayStr]);

  if (loading && poolEntries.length === 0) {
    return (
      <div className="mb-5 p-4 rounded-lg bg-[#F6F1E7] dark:bg-[#242026] border border-[#E2D9C8] dark:border-[#362F3B] animate-pulse space-y-2">
        <div className="h-3.5 w-44 bg-[#EAE3D5] dark:bg-[#322B38] rounded" />
        <div className="h-8 w-full bg-[#EFE9DD] dark:bg-[#2C2632] rounded" />
      </div>
    );
  }

  if (poolEntries.length === 0) return null;

  const activeMemory = poolEntries[shuffleIndex % poolEntries.length];
  const meta = getMoodCategoryMeta(activeMemory.mood_label, activeMemory.mood_score);
  const plainSnippet = extractPlainText(activeMemory.journal_content);
  const entryYear = Number((activeMemory.entry_date || "").split("-")[0]);
  const yearsAgo = todayYear - entryYear;

  return (
    <div className="mb-5 p-4 rounded-lg bg-[#F6F1E7] dark:bg-[#242026] border border-[#E2D9C8] dark:border-[#362F3B] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#5C4B3B] dark:text-[#DFCBB3]">
          <History className="w-3.5 h-3.5 text-[#B5483A] dark:text-[#E29B63]" />
          <span>
            {isExactYear && yearsAgo > 0
              ? `On This Day · ${yearsAgo} Tahun Lalu`
              : "On This Day · Kilas Balik"}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {poolEntries.length > 1 && (
            <button
              type="button"
              onClick={() => setShuffleIndex((i) => i + 1)}
              title="Lihat kenangan lainnya"
              className="inline-flex items-center gap-1 text-[11px] text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Lainnya ({(shuffleIndex % poolEntries.length) + 1}/{poolEntries.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onReflect(activeMemory)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D3557] dark:text-[#8FB3E8] hover:underline"
          >
            <Sparkles className="w-3 h-3 text-[#B5483A] dark:text-[#E29B63]" />
            <span>Refleksi</span>
          </button>
        </div>
      </div>

      <div className="space-y-0.5">
        {activeMemory.entry_title && (
          <div className="font-serif-diary text-sm font-semibold text-[#24201C] dark:text-[#EFE9DF] flex items-center gap-1.5">
            {activeMemory.is_pinned && (
              <Pin className="w-3 h-3 text-[#B5483A] dark:text-[#E29B63] shrink-0" />
            )}
            <span className="truncate">{activeMemory.entry_title}</span>
          </div>
        )}
        <div className="text-xs text-[#6F665A] dark:text-[#9B9082]">
          <span className="font-serif-diary font-medium text-[#24201C] dark:text-[#DDD4C6]">
            {formatDiaryLongDate(activeMemory.entry_date)}
          </span>{" "}
          · {activeMemory.mood_emoji || meta.emoji} {activeMemory.mood_label || meta.label}
        </div>
      </div>

      <p className="text-xs text-[#4F473E] dark:text-[#C8BEB0] italic leading-relaxed line-clamp-3">
        &ldquo;{plainSnippet || "(Lampiran foto kenangan)"}&rdquo;
      </p>
    </div>
  );
};
