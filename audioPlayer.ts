import { EnglishDialect, VoiceName } from '../types/vocab';

const clientAudioCache = new Map<string, string>();
let activeAudio: HTMLAudioElement | null = null;
let activeSequenceToken = 0;

export const SPEECH_RATE_STEPS = [0.6, 0.75, 1.0, 1.25, 1.4] as const;

export function getSpeechRateLabelAr(rate: number): string {
  if (rate <= 0.65) return 'بطيء جداً';
  if (rate <= 0.82) return 'بطيء';
  if (rate < 1.15) return 'عادي';
  if (rate < 1.32) return 'سريع';
  return 'سريع جداً';
}

export function stopCurrentSpeech() {
  activeSequenceToken += 1;
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export interface SpeakOptions {
  text: string;
  voice?: VoiceName;
  dialect?: EnglishDialect;
  language?: 'en' | 'ar' | 'bilingual';
  slow?: boolean;
  rate?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (errMessage: string) => void;
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_~`#>]+/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

async function speakEnglishSingle(
  options: SpeakOptions,
  sequenceToken?: number
): Promise<void> {
  const {
    text,
    voice = 'Kore',
    dialect = 'us',
    language = 'en',
    slow = false,
    rate,
    onStart,
    onEnd,
    onError,
  } = options;

  const cleanText = cleanTextForSpeech(text);
  if (!cleanText) return;

  const targetRate =
    typeof rate === 'number' && Number.isFinite(rate)
      ? Math.min(1.5, Math.max(0.5, rate))
      : slow
        ? 0.72
        : 1.0;

  const requestSlowVoice = typeof rate === 'number' ? rate < 0.7 : slow;
  const cacheKey = `${voice}::${dialect}::${language}::${requestSlowVoice ? 'slow' : 'normal'}::${cleanText.toLowerCase()}`;
  onStart?.();

  try {
    let dataUrl = clientAudioCache.get(cacheKey);

    if (!dataUrl) {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanText,
          voice,
          dialect,
          language,
          slow: requestSlowVoice,
        }),
      });

      if (sequenceToken !== undefined && sequenceToken !== activeSequenceToken) {
        onEnd?.();
        return;
      }

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'فشل تشغيل النطق من الخادم');
      }

      const data = (await response.json()) as { audioBase64?: string; mimeType?: string };
      if (!data.audioBase64) {
        throw new Error('لم يتم استلام الصوت.');
      }

      dataUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
      clientAudioCache.set(cacheKey, dataUrl);
    }

    if (sequenceToken !== undefined && sequenceToken !== activeSequenceToken) {
      onEnd?.();
      return;
    }

    await new Promise<void>((resolve) => {
      const audio = new Audio(dataUrl);
      // Adjust playback rate smoothly; if server already slowed audio slightly (<0.7), normalize relative rate
      audio.playbackRate = requestSlowVoice && typeof rate === 'number' ? Math.max(0.75, rate / 0.8) : targetRate;
      activeAudio = audio;

      let settled = false;
      const finish = (errMsg?: string) => {
        if (settled) return;
        settled = true;
        if (activeAudio === audio) activeAudio = null;
        onEnd?.();
        if (errMsg) onError?.(errMsg);
        resolve();
      };

      audio.onended = () => finish();
      audio.onerror = () => finish('تعذر تشغيل الملف الصوتي.');
      audio.onpause = () => {
        if (!audio.ended) finish();
      };

      audio.play().catch((playErr) => {
        finish(playErr instanceof Error ? playErr.message : 'تعذر تشغيل الصوت.');
      });
    });
  } catch (err) {
    if (sequenceToken !== undefined && sequenceToken !== activeSequenceToken) {
      onEnd?.();
      return;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        await new Promise<void>((resolve) => {
          const utterance = new SpeechSynthesisUtterance(cleanText);
          const hasArabicChars = /[\u0600-\u06FF]/.test(cleanText);
          const targetLang =
            language === 'ar' || (language === 'bilingual' && hasArabicChars && !/[A-Za-z]{4,}/.test(cleanText))
              ? 'ar-SA'
              : dialect === 'uk'
                ? 'en-GB'
                : 'en-US';
          utterance.lang = targetLang;
          const voices = window.speechSynthesis.getVoices?.() || [];
          const matchedVoice =
            voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
            voices.find((v) =>
              v.lang.toLowerCase().startsWith(targetLang.toLowerCase().slice(0, 2))
            );
          if (matchedVoice) {
            utterance.voice = matchedVoice;
          }
          utterance.rate = targetRate;
          let done = false;
          const complete = (msg?: string) => {
            if (done) return;
            done = true;
            onEnd?.();
            if (msg) onError?.(msg);
            resolve();
          };
          utterance.onend = () => complete();
          utterance.onerror = () =>
            complete(err instanceof Error ? err.message : 'تعذر نطق الكلمة.');
          window.speechSynthesis.speak(utterance);
        });
        return;
      } catch {
        // Fall through
      }
    }
    onEnd?.();
    onError?.(err instanceof Error ? err.message : 'تعذر نطق الكلمة.');
  }
}

export async function speakEnglish(options: SpeakOptions): Promise<void> {
  if (!options.text.trim()) return;
  stopCurrentSpeech();
  const token = activeSequenceToken;
  await speakEnglishSingle(options, token);
}

export interface GraduatedSpeakOptions {
  text: string;
  voice?: VoiceName;
  dialect?: EnglishDialect;
  rates?: number[];
  onStepChange?: (stepRate: number | null, stepIndex: number) => void;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (errMessage: string) => void;
}

/**
 * Graduated stepped playback: speaks slowly first, then medium, then natural/fast pace.
 */
export async function speakEnglishGraduated({
  text,
  voice = 'Kore',
  dialect = 'us',
  rates = [0.65, 0.95, 1.25],
  onStepChange,
  onStart,
  onEnd,
  onError,
}: GraduatedSpeakOptions): Promise<void> {
  const cleanText = text.trim();
  if (!cleanText || rates.length === 0) return;

  stopCurrentSpeech();
  const token = activeSequenceToken;
  onStart?.();

  for (let i = 0; i < rates.length; i++) {
    if (token !== activeSequenceToken) break;
    const stepRate = rates[i];
    onStepChange?.(stepRate, i);

    await speakEnglishSingle(
      {
        text: cleanText,
        voice,
        dialect,
        rate: stepRate,
        onError,
      },
      token
    );

    if (token !== activeSequenceToken) break;
    if (i < rates.length - 1) {
      await new Promise((r) => window.setTimeout(r, 240));
    }
  }

  onStepChange?.(null, -1);
  onEnd?.();
}
