import React, { useState, useRef, useEffect } from "react";
import { Volume2, Play, Pause, Upload } from "lucide-react";

export interface AmbientTrack {
  id: string;
  label: string;
  fileName: string;
  src: string;
}

export const AMBIENT_TRACK: AmbientTrack = {
  id: "rain",
  label: "Rintik Hujan Malam",
  fileName: "rain.mp3",
  src: "/sounds/rain.mp3",
};

export const AmbientSoundPlayer: React.FC = () => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);

  const [customUrl, setCustomUrl] = useState<string | null>(null);
  const [customName, setCustomName] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.45);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);

  const activeSrc = customUrl || AMBIENT_TRACK.src;

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  useEffect(() => {
    return () => {
      if (customUrl) URL.revokeObjectURL(customUrl);
    };
  }, [customUrl]);

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    setAudioNotice(null);

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
      setAudioNotice(
        customUrl
          ? "File audio tidak dapat diputar."
          : `Template public/sounds/${AMBIENT_TRACK.fileName} masih kosong. Simpan file MP3 Anda di folder tersebut atau pilih MP3 lokal.`
      );
    }
  };

  const handleResetToDefault = () => {
    if (customUrl) {
      URL.revokeObjectURL(customUrl);
      setCustomUrl(null);
      setCustomName(null);
    }
    setAudioNotice(null);
    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
  };

  const handleUploadLocalMp3 = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (customUrl) URL.revokeObjectURL(customUrl);
    const objectUrl = URL.createObjectURL(file);
    setCustomUrl(objectUrl);
    setCustomName(file.name);
    setAudioNotice(null);

    setTimeout(() => {
      audioRef.current
        ?.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }, 50);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#3B342D] dark:text-[#DDD4C6]">
        <button
          type="button"
          onClick={handleTogglePlay}
          title={isPlaying ? "Jeda suara latar" : "Putar suara latar"}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            isPlaying
              ? "bg-[#1D3557] dark:bg-[#2E4A73] border-[#1D3557] dark:border-[#2E4A73] text-[#FCFBF7]"
              : "bg-[#FCFBF7] dark:bg-[#242026] border-[#D4CBBA] dark:border-[#3A3340] text-[#24201C] dark:text-[#EFE9DF] hover:bg-[#EFE9DD] dark:hover:bg-[#2E2834]"
          }`}
        >
          {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span>{isPlaying ? "Jeda" : "Suara Latar"}</span>
        </button>

        <span className="text-xs text-[#5E5549] dark:text-[#A89D8E] max-w-[200px] truncate">
          {customUrl ? `Lokal: ${customName}` : `${AMBIENT_TRACK.label} (${AMBIENT_TRACK.fileName})`}
        </span>

        {customUrl && (
          <button
            type="button"
            onClick={handleResetToDefault}
            className="text-[11px] text-[#6F665A] dark:text-[#9B9082] hover:underline whitespace-nowrap shrink-0"
          >
            Reset
          </button>
        )}

        <div className="inline-flex items-center gap-1.5">
          <Volume2 className="w-3.5 h-3.5 text-[#6F665A] dark:text-[#9B9082]" />
          <input
            type="range"
            aria-label="Volume suara latar"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="w-16 accent-[#1D3557] dark:accent-[#8FB3E8] cursor-pointer"
          />
        </div>

        <button
          type="button"
          onClick={() => localFileInputRef.current?.click()}
          title="Putar file MP3 dari perangkat"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-[#1D3557] dark:text-[#8FB3E8] hover:bg-[#EFE9DD] dark:hover:bg-[#2E2834] transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="w-3 h-3" />
          <span>MP3 Lokal</span>
        </button>

        <input
          ref={localFileInputRef}
          type="file"
          accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/*"
          onChange={handleUploadLocalMp3}
          className="hidden"
        />

        <audio
          ref={audioRef}
          src={activeSrc}
          loop
          onError={() => {
            if (isPlaying) {
              setIsPlaying(false);
              setAudioNotice(
                `Template public/sounds/${AMBIENT_TRACK.fileName} belum berisi audio. Simpan MP3 Anda di folder tersebut atau gunakan MP3 Lokal.`
              );
            }
          }}
        />
      </div>

      {audioNotice && (
        <p className="text-[11px] text-[#B5483A] dark:text-rose-300 leading-snug">{audioNotice}</p>
      )}
    </div>
  );
};
