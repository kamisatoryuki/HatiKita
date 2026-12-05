import React, { useState, useEffect } from "react";
import { Quote, RefreshCw, ChevronDown, ChevronUp } from "lucide-react";
import { apiFetch } from "../utils/apiClient";

const DAILY_QUOTE_STORAGE_KEY = "hatikita_daily_quote_v1";

interface DailyQuoteRecord {
  date: string;
  quote: string;
  author: string;
}

export const DailyQuoteBanner: React.FC = () => {
  const todayStr = new Date().toISOString().split("T")[0];
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  const [record, setRecord] = useState<DailyQuoteRecord | null>(() => {
    try {
      const raw = localStorage.getItem(DAILY_QUOTE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DailyQuoteRecord;
      if (parsed && parsed.date === todayStr && parsed.quote) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchNewQuote = async (exclude?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/ai/daily-quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ excludeQuote: exclude }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat kutipan AI.");

      const nextRecord: DailyQuoteRecord = {
        date: todayStr,
        quote: data.quote,
        author: data.author,
      };
      localStorage.setItem(DAILY_QUOTE_STORAGE_KEY, JSON.stringify(nextRecord));
      setRecord(nextRecord);
    } catch (err: any) {
      setError(err.message || "Tidak dapat memuat kutipan harian.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isExpanded && (!record || record.date !== todayStr)) {
      fetchNewQuote();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isExpanded, todayStr]);

  return (
    <div className="px-6 sm:px-10 sm:pr-14 py-2.5 bg-[#FAF7F0] dark:bg-[#221E25] border-b border-[#EAE3D5] dark:border-[#2E2832] transition-colors duration-200">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          className="inline-flex items-center gap-2 text-xs font-medium text-[#5E5549] dark:text-[#C8BEB0] hover:text-[#24201C] dark:hover:text-[#EFE9DF] transition-colors min-w-0"
        >
          <Quote className="w-3.5 h-3.5 text-[#B5483A] dark:text-[#E29B63] shrink-0" />
          <span className="truncate">Kutipan Refleksi Harian AI</span>
          {!isExpanded && record?.quote && (
            <span className="hidden md:inline text-[11px] font-normal italic text-[#8E8477] dark:text-[#8A7F90] truncate max-w-md">
              — &ldquo;{record.quote}&rdquo;
            </span>
          )}
          {isExpanded ? (
            <ChevronUp className="w-3.5 h-3.5 text-[#8E8477] shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[#8E8477] shrink-0" />
          )}
        </button>

        {isExpanded && (
          <button
            type="button"
            onClick={() => fetchNewQuote(record?.quote)}
            disabled={loading}
            title="Buat kutipan acak baru dari AI"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[#1D3557] dark:text-[#8FB3E8] hover:bg-[#EFE9DD] dark:hover:bg-[#2E2835] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{loading ? "Membuat..." : error && !record ? "Coba Lagi" : "Kutipan Baru"}</span>
          </button>
        )}
      </div>

      {isExpanded && (
        <div className="mt-2.5 pl-5.5 pb-1">
          {loading && !record ? (
            <p className="text-xs italic text-[#7D7366] dark:text-[#9B9082]">
              Merangkai kutipan harian untuk lembaran hari ini...
            </p>
          ) : error && !record ? (
            <p className="text-xs text-[#B5483A] dark:text-rose-300">{error}</p>
          ) : record ? (
            <div className="space-y-0.5">
              <p className="font-serif-diary italic text-sm text-[#24201C] dark:text-[#EFE9DF] leading-relaxed">
                &ldquo;{record.quote}&rdquo;
              </p>
              <div className="text-[11px] text-[#7D7366] dark:text-[#9B9082]">
                {record.author}
                {error && <span className="text-[#B5483A] dark:text-rose-300 ml-2">({error})</span>}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
