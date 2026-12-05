import React from "react";
import { useThemeMode } from "../context/ThemeContext";

export const DIARY_INK_COLORS = [
  { name: "Tinta Utama", value: "#24201C", darkValue: "#EFE9DF" },
  { name: "Biru Pena", value: "#1D3557", darkValue: "#8FB3E8" },
  { name: "Merah Marun", value: "#B5483A", darkValue: "#E87A6B" },
  { name: "Hijau Lumut", value: "#2D6A4F", darkValue: "#74C69D" },
  { name: "Coklat Sepia", value: "#7F5539", darkValue: "#D4A373" },
  { name: "Ungu Senja", value: "#5E4B8B", darkValue: "#B8A9E3" },
];

const LIGHT_TO_DARK_INK: Record<string, string> = {
  "#24201c": "#EFE9DF",
  "rgb(36, 32, 28)": "#EFE9DF",
  "#1d3557": "#8FB3E8",
  "rgb(29, 53, 87)": "#8FB3E8",
  "#b5483a": "#E87A6B",
  "rgb(181, 72, 58)": "#E87A6B",
  "#2d6a4f": "#74C69D",
  "rgb(45, 106, 79)": "#74C69D",
  "#7f5539": "#D4A373",
  "rgb(127, 85, 57)": "#D4A373",
  "#5e4b8b": "#B8A9E3",
  "rgb(94, 75, 139)": "#B8A9E3",
};

const DARK_TO_LIGHT_INK: Record<string, string> = {
  "#efe9df": "#24201C",
  "rgb(239, 233, 223)": "#24201C",
  "#8fb3e8": "#1D3557",
  "rgb(143, 179, 232)": "#1D3557",
  "#e87a6b": "#B5483A",
  "rgb(232, 122, 107)": "#B5483A",
  "#74c69d": "#2D6A4F",
  "rgb(116, 198, 157)": "#2D6A4F",
  "#d4a373": "#7F5539",
  "rgb(212, 163, 115)": "#7F5539",
  "#b8a9e3": "#5E4B8B",
  "rgb(184, 169, 227)": "#5E4B8B",
};

function adaptColorForTheme(colorAttr: string, isDark: boolean): string {
  const normalized = colorAttr.trim().toLowerCase().replace(/\s+/g, " ");
  if (isDark) {
    return LIGHT_TO_DARK_INK[normalized] || colorAttr;
  }
  return DARK_TO_LIGHT_INK[normalized] || colorAttr;
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isSafeImageSrc(src: string): boolean {
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(src.trim())) {
    return true;
  }
  return isSafeHttpUrl(src);
}

function isSafeColorValue(color: string): boolean {
  const trimmed = color.trim();
  return (
    /^#[0-9a-fA-F]{3,6}$/.test(trimmed) ||
    /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/.test(trimmed)
  );
}

export function extractPlainText(content: string): string {
  if (!content) return "";
  const stripped = content.replace(/^<!--htk:[\s\S]*?-->\s*/i, "");
  if (typeof window !== "undefined" && "DOMParser" in window) {
    const doc = new DOMParser().parseFromString(stripped, "text/html");
    return (doc.body.textContent || "").trim();
  }
  return stripped.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function sanitizeDiaryHtml(rawHtml: string): string {
  if (typeof window === "undefined" || !("DOMParser" in window)) {
    return rawHtml;
  }

  const doc = new DOMParser().parseFromString(rawHtml, "text/html");

  const cleanNode = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === "br") {
      return document.createElement("br");
    }

    if (tag === "img") {
      const src = el.getAttribute("src") || "";
      if (!isSafeImageSrc(src)) return null;
      const img = document.createElement("img");
      img.setAttribute("src", src);
      img.setAttribute("alt", (el.getAttribute("alt") || "Foto diary").slice(0, 120));
      return img;
    }

    if (tag === "a") {
      const href = el.getAttribute("href") || "";
      if (!isSafeHttpUrl(href)) {
        const span = document.createElement("span");
        el.childNodes.forEach((c) => {
          const cleaned = cleanNode(c);
          if (cleaned) span.appendChild(cleaned);
        });
        return span;
      }
      const a = document.createElement("a");
      a.setAttribute("href", href);
      el.childNodes.forEach((c) => {
        const cleaned = cleanNode(c);
        if (cleaned) a.appendChild(cleaned);
      });
      return a;
    }

    const allowedTags = new Set([
      "b",
      "strong",
      "i",
      "em",
      "u",
      "s",
      "strike",
      "p",
      "div",
      "span",
      "font",
      "ul",
      "ol",
      "li",
    ]);

    if (!allowedTags.has(tag)) {
      const fragment = document.createDocumentFragment();
      el.childNodes.forEach((c) => {
        const cleaned = cleanNode(c);
        if (cleaned) fragment.appendChild(cleaned);
      });
      return fragment;
    }

    const outTag = tag === "font" ? "span" : tag;
    const out = document.createElement(outTag);

    const inlineColor = el.style?.color || el.getAttribute("color") || "";
    if (inlineColor && isSafeColorValue(inlineColor)) {
      out.style.color = inlineColor;
    }

    el.childNodes.forEach((c) => {
      const cleaned = cleanNode(c);
      if (cleaned) out.appendChild(cleaned);
    });
    return out;
  };

  const container = document.createElement("div");
  doc.body.childNodes.forEach((c) => {
    const cleaned = cleanNode(c);
    if (cleaned) container.appendChild(cleaned);
  });

  return container.innerHTML;
}

function renderDomNode(node: Node, key: string, isDark: boolean): React.ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const children = Array.from(el.childNodes).map((child, idx) =>
    renderDomNode(child, `${key}-${idx}`, isDark)
  );

  const colorAttr = el.style?.color || el.getAttribute("color") || "";
  const safeStyle =
    colorAttr && isSafeColorValue(colorAttr)
      ? { color: adaptColorForTheme(colorAttr, isDark) }
      : undefined;

  switch (tag) {
    case "br":
      return <br key={key} />;
    case "b":
    case "strong":
      return (
        <strong key={key} style={safeStyle} className="font-semibold">
          {children}
        </strong>
      );
    case "i":
    case "em":
      return (
        <em key={key} style={safeStyle} className="italic">
          {children}
        </em>
      );
    case "u":
      return (
        <u key={key} style={safeStyle} className="underline underline-offset-2">
          {children}
        </u>
      );
    case "s":
    case "strike":
      return (
        <s key={key} style={safeStyle} className="line-through">
          {children}
        </s>
      );
    case "ul":
      return (
        <ul key={key} className="list-disc pl-5 my-1.5 space-y-1">
          {children}
        </ul>
      );
    case "ol":
      return (
        <ol key={key} className="list-decimal pl-5 my-1.5 space-y-1">
          {children}
        </ol>
      );
    case "li":
      return (
        <li key={key} style={safeStyle}>
          {children}
        </li>
      );
    case "p":
    case "div":
      return (
        <div key={key} style={safeStyle} className="min-h-[1.25em]">
          {children}
        </div>
      );
    case "span":
    case "font":
      return (
        <span key={key} style={safeStyle}>
          {children}
        </span>
      );
    case "a": {
      const href = el.getAttribute("href") || "";
      if (!isSafeHttpUrl(href)) {
        return <span key={key}>{children}</span>;
      }
      return (
        <a
          key={key}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#1D3557] dark:text-[#8FB3E8] underline underline-offset-2 hover:text-[#B5483A] dark:hover:text-[#E87A6B] break-all"
        >
          {children}
        </a>
      );
    }
    case "img": {
      const src = el.getAttribute("src") || "";
      if (!isSafeImageSrc(src)) return null;
      return (
        <figure key={key} className="my-3">
          <img
            src={src}
            alt={el.getAttribute("alt") || "Lampiran foto buku harian"}
            referrerPolicy="no-referrer"
            className="rounded-lg border border-[#DED6C6] dark:border-[#3A3340] max-h-72 w-auto object-contain bg-[#FAF7F0] dark:bg-[#242026] p-1"
          />
        </figure>
      );
    }
    default:
      return <React.Fragment key={key}>{children}</React.Fragment>;
  }
}

export const SafeDiaryRenderer: React.FC<{ content: string }> = ({ content }) => {
  const { isDark } = useThemeMode();

  if (!content) return null;
  const cleanHtml = content.replace(/^<!--htk:[\s\S]*?-->\s*/i, "");

  const looksLikeHtml = /<[a-z][\s\S]*>/i.test(cleanHtml);
  if (!looksLikeHtml) {
    return (
      <div className="text-sm text-[#3B342D] dark:text-[#DDD4C6] dark:tracking-[0.005em] leading-relaxed whitespace-pre-wrap">
        {cleanHtml}
      </div>
    );
  }

  if (typeof window === "undefined" || !("DOMParser" in window)) {
    return (
      <div className="text-sm text-[#3B342D] dark:text-[#DDD4C6] dark:tracking-[0.005em] leading-relaxed whitespace-pre-wrap">
        {extractPlainText(cleanHtml)}
      </div>
    );
  }

  const doc = new DOMParser().parseFromString(cleanHtml, "text/html");
  const nodes = Array.from(doc.body.childNodes).map((node, idx) =>
    renderDomNode(node, `diary-${idx}`, isDark)
  );

  return (
    <div className="text-sm text-[#3B342D] dark:text-[#DDD4C6] dark:tracking-[0.005em] leading-relaxed space-y-1 break-words">
      {nodes}
    </div>
  );
};

export function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowedTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"];
    if (!allowedTypes.includes(file.type)) {
      reject(new Error("Format gambar harus PNG, JPG, WebP, atau GIF."));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.onload = () => {
      const result = reader.result as string;
      if (file.type === "image/gif" && file.size < 800 * 1024) {
        resolve(result);
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error("File gambar tidak valid."));
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL("image/jpeg", 0.8);
        resolve(compressed);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}
