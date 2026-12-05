import { jsPDF } from "jspdf";
import {
  AiInsight,
  JournalEntry,
  PersonalMilestone,
  formatDiaryLongDate,
  getMoodCategoryMeta,
} from "../types/journal";
import { extractPlainText } from "./safeDiaryContent";

export interface ExportBundle {
  exported_at: string;
  filters: {
    startDate: string | null;
    endDate: string | null;
    pinnedOnly: boolean;
    includeContext: boolean;
    includeGratitude: boolean;
    includeMilestones: boolean;
    includeInsights: boolean;
  };
  entries: JournalEntry[];
  milestones: PersonalMilestone[];
  insights: AiInsight[];
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportBundleToJson(bundle: ExportBundle): void {
  const cleanBundle = {
    ...bundle,
    entries: bundle.entries.map((e) => ({
      id: e.id,
      entry_date: e.entry_date,
      entry_title: e.entry_title || "",
      mood_score: e.mood_score,
      mood_label: getMoodCategoryMeta(e.mood_label, e.mood_score).label,
      is_pinned: Boolean(e.is_pinned),
      plain_text: extractPlainText(e.journal_content),
      html_content: e.journal_content,
      prompt: e.prompt || null,
      context: bundle.filters.includeContext ? e.context || null : undefined,
      gratitude_items: bundle.filters.includeGratitude ? e.gratitude_items || [] : undefined,
      created_at: e.created_at,
    })),
  };

  const jsonStr = JSON.stringify(cleanBundle, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8;" });
  const dateStamp = new Date().toISOString().split("T")[0];
  triggerBlobDownload(blob, `hatikita-export-${dateStamp}.json`);
}

export function exportBundleToCsv(bundle: ExportBundle): void {
  const header = [
    "Tanggal",
    "Disematkan",
    "Judul",
    "Skor Mood",
    "Perasaan",
    "Pemantik",
    "Konteks (Tidur/Energi/Stres)",
    "Hal Disyukuri",
    "Isi Jurnal",
  ];

  const rows = bundle.entries.map((e) => {
    const label = getMoodCategoryMeta(e.mood_label, e.mood_score).label;
    const esc = (val: string) => `"${String(val || "").replace(/"/g, '""')}"`;
    const ctxText =
      bundle.filters.includeContext && e.context
        ? [
            e.context.sleep_quality ? `Tidur ${e.context.sleep_quality}/5` : "",
            e.context.energy_level ? `Energi ${e.context.energy_level}/5` : "",
            e.context.stress_level ? `Stres ${e.context.stress_level}/5` : "",
            e.context.activities?.length ? `Aktivitas: ${e.context.activities.join("; ")}` : "",
          ]
            .filter(Boolean)
            .join(" | ")
        : "";
    const gratitudeText =
      bundle.filters.includeGratitude && e.gratitude_items?.length
        ? e.gratitude_items.map((g) => `${g.position}. ${g.item_text}`).join(" | ")
        : "";

    return [
      e.entry_date,
      e.is_pinned ? "Ya" : "Tidak",
      esc(e.entry_title || ""),
      String(e.mood_score),
      esc(label),
      esc(e.prompt?.title || ""),
      esc(ctxText),
      esc(gratitudeText),
      esc(extractPlainText(e.journal_content)),
    ].join(",");
  });

  const csvContent = "\uFEFF" + [header.join(","), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const dateStamp = new Date().toISOString().split("T")[0];
  triggerBlobDownload(blob, `hatikita-diary-${dateStamp}.csv`);
}

// Strip non-Latin-1 emojis cleanly so standard PDF fonts render clean ASCII/Latin text
function sanitizePdfText(text: string): string {
  return String(text || "")
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function exportBundleToPdf(bundle: ExportBundle): void {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 48;
  const maxWidth = pageWidth - marginX * 2;
  let cursorY = 56;

  const ensureSpace = (needed: number) => {
    if (cursorY + needed > pageHeight - 52) {
      doc.addPage();
      cursorY = 52;
    }
  };

  const writeWrapped = (
    text: string,
    fontSize: number,
    style: "normal" | "bold" | "italic" = "normal",
    color: [number, number, number] = [36, 32, 28],
    lineHeightRatio = 1.45
  ) => {
    const clean = sanitizePdfText(text);
    if (!clean) return;
    doc.setFont("helvetica", style);
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(clean, maxWidth) as string[];
    const step = fontSize * lineHeightRatio;
    for (const line of lines) {
      ensureSpace(step);
      doc.text(line, marginX, cursorY);
      cursorY += step;
    }
  };

  // Document Cover Header
  writeWrapped("HatiKita - Arsip Buku Harian Pribadi", 18, "bold", [29, 53, 87], 1.3);
  cursorY += 4;
  const rangeText =
    bundle.filters.startDate || bundle.filters.endDate
      ? `Rentang: ${bundle.filters.startDate || "Awal"} s.d. ${bundle.filters.endDate || "Sekarang"}`
      : "Rentang: Semua Catatan";
  writeWrapped(
    `${rangeText} | ${bundle.entries.length} catatan | Diekspor ${new Date().toLocaleDateString("id-ID")}`,
    9.5,
    "normal",
    [111, 102, 90]
  );
  cursorY += 8;
  doc.setDrawColor(216, 208, 192);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 20;

  // Entries Section
  if (bundle.entries.length === 0) {
    writeWrapped("Tidak ada entri jurnal pada rentang/filter yang dipilih.", 11, "italic", [111, 102, 90]);
  } else {
    bundle.entries.forEach((entry, idx) => {
      ensureSpace(70);
      const moodMeta = getMoodCategoryMeta(entry.mood_label, entry.mood_score);
      const pinTag = entry.is_pinned ? " [Disematkan]" : "";
      const heading = entry.entry_title
        ? `${entry.entry_title}${pinTag}`
        : `${formatDiaryLongDate(entry.entry_date)}${pinTag}`;

      writeWrapped(heading, 13, "bold", [36, 32, 28], 1.3);
      writeWrapped(
        `${formatDiaryLongDate(entry.entry_date)} | ${entry.mood_label || moodMeta.label} (${entry.mood_score}/5)`,
        9.5,
        "normal",
        [29, 53, 87],
        1.4
      );

      if (entry.prompt) {
        writeWrapped(`Pemantik: ${entry.prompt.title} - "${entry.prompt.prompt_text}"`, 9.5, "italic", [111, 102, 90]);
      }

      if (bundle.filters.includeContext && entry.context) {
        const parts = [
          entry.context.sleep_quality ? `Tidur: ${entry.context.sleep_quality}/5` : "",
          entry.context.energy_level ? `Energi: ${entry.context.energy_level}/5` : "",
          entry.context.stress_level ? `Stres: ${entry.context.stress_level}/5` : "",
          entry.context.activities?.length ? `Aktivitas: ${entry.context.activities.join(", ")}` : "",
        ].filter(Boolean);
        if (parts.length > 0) {
          writeWrapped(`Konteks Harian: ${parts.join(" | ")}`, 9, "normal", [94, 85, 73]);
        }
        if (entry.context.notes) {
          writeWrapped(`Catatan Konteks: ${entry.context.notes}`, 9, "italic", [94, 85, 73]);
        }
      }

      cursorY += 4;
      const bodyText = extractPlainText(entry.journal_content) || "(Lampiran foto)";
      writeWrapped(bodyText, 10.5, "normal", [59, 52, 45], 1.5);

      if (bundle.filters.includeGratitude && entry.gratitude_items && entry.gratitude_items.length > 0) {
        cursorY += 4;
        writeWrapped("Hal yang Disyukuri:", 9.5, "bold", [45, 106, 79]);
        entry.gratitude_items.forEach((g, gi) => {
          writeWrapped(`${gi + 1}. ${g.item_text}`, 9.5, "normal", [59, 52, 45]);
        });
      }

      if (idx < bundle.entries.length - 1) {
        cursorY += 10;
        ensureSpace(20);
        doc.setDrawColor(234, 227, 213);
        doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
        cursorY += 16;
      }
    });
  }

  // Milestones Section
  if (bundle.filters.includeMilestones && bundle.milestones.length > 0) {
    cursorY += 24;
    ensureSpace(60);
    doc.setDrawColor(216, 208, 192);
    doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
    cursorY += 18;
    writeWrapped("Pencapaian Pribadi (Personal Milestones)", 14, "bold", [29, 53, 87]);
    cursorY += 6;
    for (const m of bundle.milestones) {
      ensureSpace(40);
      writeWrapped(`${formatDiaryLongDate(m.milestone_date)} - ${m.title} (${m.category})`, 10.5, "bold", [36, 32, 28]);
      if (m.description) {
        writeWrapped(m.description, 9.5, "normal", [94, 85, 73]);
      }
      cursorY += 4;
    }
  }

  // Insights Section
  if (bundle.filters.includeInsights && bundle.insights.length > 0) {
    cursorY += 24;
    ensureSpace(60);
    doc.setDrawColor(216, 208, 192);
    doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
    cursorY += 18;
    writeWrapped("Arsip Insight AI Tersimpan", 14, "bold", [181, 72, 58]);
    cursorY += 6;
    for (const ins of bundle.insights) {
      ensureSpace(45);
      const insDate = ins.created_at ? String(ins.created_at).split("T")[0] : "";
      writeWrapped(`[${ins.insight_type}] ${insDate}`, 9.5, "bold", [94, 85, 73]);
      writeWrapped(ins.content, 10, "normal", [59, 52, 45]);
      cursorY += 8;
    }
  }

  const dateStamp = new Date().toISOString().split("T")[0];
  doc.save(`hatikita-diary-${dateStamp}.pdf`);
}
