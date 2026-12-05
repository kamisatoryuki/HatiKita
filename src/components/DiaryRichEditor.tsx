import React, { useRef, useState, useEffect } from "react";
import {
  Bold,
  Italic,
  Underline,
  List,
  Link2,
  ImagePlus,
  Palette,
  Mic,
  Square,
  Loader2,
  X,
} from "lucide-react";
import { useThemeMode } from "../context/ThemeContext";
import {
  DIARY_INK_COLORS,
  compressImageToDataUrl,
  extractPlainText,
  isSafeHttpUrl,
  sanitizeDiaryHtml,
} from "../utils/safeDiaryContent";
import { apiFetch } from "../utils/apiClient";

interface DiaryRichEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minRows?: number;
  focusTrigger?: number;
}

export const DiaryRichEditor: React.FC<DiaryRichEditorProps> = ({
  value,
  onChange,
  placeholder = "Dear diary, hari ini aku ingin bercerita tentang...",
  minRows = 10,
  focusTrigger,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const { isDark } = useThemeMode();
  const [showColorMenu, setShowColorMenu] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [editorError, setEditorError] = useState<string | null>(null);
  const [activeColor, setActiveColor] = useState("#24201C");

  // Voice recording & transcription states
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value === "" && el.innerHTML !== "") {
      el.innerHTML = "";
    } else if (value !== "" && el.innerHTML !== value && document.activeElement !== el) {
      el.innerHTML = value;
    }
  }, [value]);

  useEffect(() => {
    if (focusTrigger && editorRef.current) {
      editorRef.current.focus();
    }
  }, [focusTrigger]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const emitChange = () => {
    if (!editorRef.current) return;
    const cleaned = sanitizeDiaryHtml(editorRef.current.innerHTML);
    const hasImage = /<img\b/i.test(cleaned);
    const hasText = extractPlainText(cleaned).length > 0;
    onChange(hasText || hasImage ? cleaned : "");
  };

  const runCommand = (cmd: string, arg?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, arg);
    emitChange();
  };

  const handleApplyColor = (hex: string) => {
    setActiveColor(hex);
    setShowColorMenu(false);
    restoreSelection();
    document.execCommand("styleWithCSS", false, "true");
    document.execCommand("foreColor", false, hex);
    emitChange();
  };

  const handleOpenLinkPopover = () => {
    saveSelection();
    setShowColorMenu(false);
    setEditorError(null);
    setShowLinkInput((prev) => !prev);
  };

  const handleInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    let normalized = linkUrl.trim();
    if (!normalized) return;
    if (!/^https?:\/\//i.test(normalized)) {
      normalized = `https://${normalized}`;
    }
    if (!isSafeHttpUrl(normalized)) {
      setEditorError("Tautan harus diawali dengan http:// atau https://");
      return;
    }

    restoreSelection();
    const labelText = linkLabel.trim() || normalized;
    const anchor = document.createElement("a");
    anchor.href = normalized;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.textContent = labelText;

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(anchor);
      const space = document.createTextNode(" ");
      anchor.after(space);
      range.setStartAfter(space);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else if (editorRef.current) {
      editorRef.current.appendChild(anchor);
      editorRef.current.appendChild(document.createTextNode(" "));
    }

    setLinkUrl("");
    setLinkLabel("");
    setShowLinkInput(false);
    setEditorError(null);
    emitChange();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setEditorError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      restoreSelection();

      const img = document.createElement("img");
      img.src = dataUrl;
      img.alt = file.name.slice(0, 80);
      img.className = "rounded-lg border border-[#DED6C6] max-h-64 w-auto object-contain my-2";

      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        range.insertNode(img);
        const br = document.createElement("br");
        img.after(br);
        range.setStartAfter(br);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      } else if (editorRef.current) {
        editorRef.current.appendChild(img);
        editorRef.current.appendChild(document.createElement("br"));
      }

      emitChange();
    } catch (err: any) {
      setEditorError(err.message || "Gagal mengunggah gambar.");
    }
  };

  const insertTranscribedText = (transcript: string) => {
    if (!transcript.trim()) return;
    restoreSelection();
    const sel = window.getSelection();
    const textNode = document.createTextNode(`${transcript.trim()} `);
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else if (editorRef.current) {
      const p = document.createElement("p");
      p.textContent = transcript.trim();
      editorRef.current.appendChild(p);
    }
    emitChange();
  };

  const handleToggleVoiceRecord = async () => {
    setEditorError(null);

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setEditorError("Browser atau perangkat ini tidak mendukung perekaman mikrofon.");
      return;
    }

    try {
      saveSelection();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size < 100) return;

        setTranscribing(true);
        try {
          const base64Audio = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = String(reader.result || "");
              const commaIndex = result.indexOf(",");
              resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
            };
            reader.onerror = () => reject(new Error("Gagal membaca rekaman audio."));
            reader.readAsDataURL(blob);
          });

          const res = await apiFetch("/api/ai/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64: base64Audio,
              mimeType: blob.type || "audio/webm",
            }),
          });

          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Gagal mentranskripsikan suara.");
          if (data.transcript) {
            insertTranscribedText(data.transcript);
          } else {
            setEditorError("Suara tidak terdeteksi dengan jelas. Coba ucapkan lebih dekat.");
          }
        } catch (err: any) {
          setEditorError(err.message || "Gagal memproses transkripsi suara.");
        } finally {
          setTranscribing(false);
          setRecordSeconds(0);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setEditorError("Izin mikrofon diperlukan untuk fitur Curhat Suara.");
    }
  };

  const formattedTime = `${String(Math.floor(recordSeconds / 60)).padStart(2, "0")}:${String(
    recordSeconds % 60
  ).padStart(2, "0")}`;

  const minHeightPx = minRows * 32;

  return (
    <div className="space-y-2">
      {/* Simple Word-Style Formatting Toolbar */}
      <div className="flex flex-wrap items-center gap-1 py-1.5 px-2 rounded-lg bg-[#F5F0E6] dark:bg-[#242026] border border-[#E4DCCB] dark:border-[#362F3B] relative">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("bold")}
          title="Tebal (Bold)"
          aria-label="Tebal"
          className="p-1.5 rounded hover:bg-[#EAE2D3] dark:hover:bg-[#322C37] text-[#3B342D] dark:text-[#DDD4C6] transition-colors"
        >
          <Bold className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("italic")}
          title="Miring (Italic)"
          aria-label="Miring"
          className="p-1.5 rounded hover:bg-[#EAE2D3] dark:hover:bg-[#322C37] text-[#3B342D] dark:text-[#DDD4C6] transition-colors"
        >
          <Italic className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("underline")}
          title="Garis Bawah (Underline)"
          aria-label="Garis bawah"
          className="p-1.5 rounded hover:bg-[#EAE2D3] dark:hover:bg-[#322C37] text-[#3B342D] dark:text-[#DDD4C6] transition-colors"
        >
          <Underline className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand("insertUnorderedList")}
          title="Daftar Poin (Bullet List)"
          aria-label="Daftar poin"
          className="p-1.5 rounded hover:bg-[#EAE2D3] dark:hover:bg-[#322C37] text-[#3B342D] dark:text-[#DDD4C6] transition-colors"
        >
          <List className="w-3.5 h-3.5" />
        </button>

        <span className="w-px h-4 bg-[#D8D0C0] dark:bg-[#3B3440] mx-1" aria-hidden="true" />

        {/* Ink Color Picker */}
        <div className="relative">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              saveSelection();
            }}
            onClick={() => {
              setShowLinkInput(false);
              setShowColorMenu((prev) => !prev);
            }}
            title="Warna Tinta"
            aria-label="Warna tinta"
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[#EAE2D3] dark:hover:bg-[#322C37] text-[#3B342D] dark:text-[#DDD4C6] text-xs transition-colors"
          >
            <Palette className="w-3.5 h-3.5" />
            <span
              className="w-2.5 h-2.5 rounded-full border border-black/15 dark:border-white/25"
              style={{
                backgroundColor: isDark
                  ? DIARY_INK_COLORS.find((c) => c.value === activeColor || c.darkValue === activeColor)?.darkValue || activeColor
                  : activeColor,
              }}
            />
          </button>

          {showColorMenu && (
            <div className="absolute left-0 top-full mt-1.5 z-30 bg-[#FCFBF7] dark:bg-[#242026] border border-[#D8D0C0] dark:border-[#3A3340] rounded-lg p-2 shadow-md flex items-center gap-1.5">
              {DIARY_INK_COLORS.map((c) => {
                const swatchColor = isDark ? c.darkValue : c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleApplyColor(swatchColor)}
                    title={c.name}
                    aria-label={c.name}
                    className={`w-6 h-6 rounded-full border transition-transform hover:scale-110 ${
                      activeColor === c.value || activeColor === c.darkValue
                        ? "ring-2 ring-[#1D3557] dark:ring-[#8FB3E8] ring-offset-1 dark:ring-offset-[#242026]"
                        : "border-black/15 dark:border-white/20"
                    }`}
                    style={{ backgroundColor: swatchColor }}
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* Insert Link Button */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleOpenLinkPopover}
          title="Sisipkan Tautan (Link)"
          aria-label="Sisipkan tautan"
          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors ${
            showLinkInput
              ? "bg-[#1D3557] dark:bg-[#2E4A73] text-[#FCFBF7]"
              : "hover:bg-[#EAE2D3] dark:hover:bg-[#322C37] text-[#3B342D] dark:text-[#DDD4C6]"
          }`}
        >
          <Link2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Link</span>
        </button>

        {/* Upload Image Button */}
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            saveSelection();
          }}
          onClick={() => fileInputRef.current?.click()}
          title="Unggah Foto Kenangan"
          aria-label="Unggah foto"
          className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[#EAE2D3] dark:hover:bg-[#322C37] text-[#3B342D] dark:text-[#DDD4C6] text-xs transition-colors"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Foto</span>
        </button>

        <span className="w-px h-4 bg-[#D8D0C0] dark:bg-[#3B3440] mx-1" aria-hidden="true" />

        {/* Voice Curhat & AI Transcription Button */}
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            saveSelection();
          }}
          onClick={handleToggleVoiceRecord}
          disabled={transcribing}
          title={isRecording ? "Hentikan & Transkripsikan" : "Curhat Suara (Rekam & Tulis Otomatis)"}
          aria-label="Curhat suara"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            isRecording
              ? "bg-[#B5483A] text-white"
              : transcribing
              ? "bg-[#EAE2D3] dark:bg-[#322C37] text-[#6F665A] dark:text-[#9B9082]"
              : "hover:bg-[#EAE2D3] dark:hover:bg-[#322C37] text-[#1D3557] dark:text-[#8FB3E8]"
          }`}
        >
          {transcribing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Menyalin suara...</span>
            </>
          ) : isRecording ? (
            <>
              <Square className="w-3 h-3 fill-current" />
              <span className="font-mono tabular-nums">Stop · {formattedTime}</span>
            </>
          ) : (
            <>
              <Mic className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Suara</span>
            </>
          )}
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {/* Inline Link Insertion Popover */}
      {showLinkInput && (
        <form
          onSubmit={handleInsertLink}
          className="p-3 rounded-lg bg-[#FAF7F0] dark:bg-[#242026] border border-[#D8D0C0] dark:border-[#3A3340] space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#24201C] dark:text-[#EFE9DF]">Sisipkan Tautan</span>
            <button
              type="button"
              onClick={() => setShowLinkInput(false)}
              className="text-[#8E8477] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
              aria-label="Tutup form link"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://contoh.com"
              className="px-2.5 py-1.5 rounded border border-[#D8D0C0] dark:border-[#3A3340] bg-white dark:bg-[#1C191E] text-xs text-[#24201C] dark:text-[#EFE9DF] placeholder:text-[#9E9484] dark:placeholder:text-[#786E7C] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8]"
              required
            />
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Teks tautan (opsional)"
              className="px-2.5 py-1.5 rounded border border-[#D8D0C0] dark:border-[#3A3340] bg-white dark:bg-[#1C191E] text-xs text-[#24201C] dark:text-[#EFE9DF] placeholder:text-[#9E9484] dark:placeholder:text-[#786E7C] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8]"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-3 py-1 bg-[#1D3557] hover:bg-[#152843] dark:bg-[#2E4A73] dark:hover:bg-[#395A8C] text-[#FCFBF7] text-xs font-medium rounded transition-colors"
            >
              Tambahkan Link
            </button>
          </div>
        </form>
      )}

      {editorError && (
        <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-3 py-1.5 rounded">
          {editorError}
        </div>
      )}

      {/* Ruled Diary Paper Editable Area */}
      <div className="relative border-b border-[#EAE3D5] dark:border-[#2E2832]">
        {!value && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-1 text-sm italic text-[#A39A8B] dark:text-[#6E6474] leading-[32px]"
          >
            {placeholder}
          </div>
        )}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={emitChange}
          onBlur={saveSelection}
          style={{ minHeight: `${minHeightPx}px` }}
          className="diary-ruled-paper w-full px-1 py-0 text-sm text-[#24201C] dark:text-[#EFE9DF] focus:outline-none overflow-y-auto [&_a]:text-[#1D3557] dark:[&_a]:text-[#8FB3E8] [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_img]:rounded-lg [&_img]:border [&_img]:border-[#DED6C6] dark:[&_img]:border-[#3A3340] [&_img]:max-h-64 [&_img]:my-2"
        />
      </div>
    </div>
  );
};
