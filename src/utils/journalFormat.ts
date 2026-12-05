const META_PREFIX = "<!--htk:";
const META_SUFFIX = "-->";

export interface PackedDiaryMeta {
  title?: string;
  moodLabel?: string;
  moodEmoji?: string;
}

export function packJournalContent(
  htmlContent: string,
  meta: PackedDiaryMeta
): string {
  const cleanContent = htmlContent.replace(/^<!--htk:[\s\S]*?-->\s*/i, "").trim();
  const payload: PackedDiaryMeta = {};
  if (meta.title && meta.title.trim()) payload.title = meta.title.trim().slice(0, 160);
  if (meta.moodLabel && meta.moodLabel.trim()) payload.moodLabel = meta.moodLabel.trim().slice(0, 60);
  if (meta.moodEmoji && meta.moodEmoji.trim()) payload.moodEmoji = meta.moodEmoji.trim().slice(0, 16);

  if (Object.keys(payload).length === 0) {
    return cleanContent;
  }

  // Escape any "-->" sequence defensively inside JSON string
  const json = JSON.stringify(payload).replace(/-->/g, "--\\u003e");
  return `${META_PREFIX}${json}${META_SUFFIX}\n${cleanContent}`;
}

export function unpackJournalContent(rawContent: string): {
  title: string;
  moodLabel?: string;
  moodEmoji?: string;
  htmlContent: string;
} {
  if (!rawContent) {
    return { title: "", htmlContent: "" };
  }

  const match = rawContent.match(/^<!--htk:([\s\S]*?)-->\s*([\s\S]*)$/);
  if (!match) {
    return { title: "", htmlContent: rawContent };
  }

  try {
    const parsed = JSON.parse(match[1]) as PackedDiaryMeta;
    return {
      title: typeof parsed.title === "string" ? parsed.title : "",
      moodLabel: typeof parsed.moodLabel === "string" ? parsed.moodLabel : undefined,
      moodEmoji: typeof parsed.moodEmoji === "string" ? parsed.moodEmoji : undefined,
      htmlContent: match[2] || "",
    };
  } catch {
    return { title: "", htmlContent: rawContent };
  }
}
