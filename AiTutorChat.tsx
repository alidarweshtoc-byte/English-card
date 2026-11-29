import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Gauge,
  Languages,
  Loader2,
  MessageSquareText,
  Mic,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ChatMessage,
  ChatMode,
  EnglishDialect,
  VocabWord,
  VoiceName,
} from '../types/vocab';
import { speakEnglish, stopCurrentSpeech } from '../utils/audioPlayer';

interface AiTutorChatProps {
  messages: ChatMessage[];
  onChangeMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  chatMode: ChatMode;
  onChangeChatMode: (mode: ChatMode) => void;
  words: VocabWord[];
  selectedVoice: VoiceName;
  compact?: boolean;
}

type TutorScenario = 'free' | 'travel' | 'work' | 'restaurant' | 'daily' | 'weak_words';

const MODE_LABELS: Array<{ id: ChatMode; label: string }> = [
  { id: 'conversation', label: 'محادثة صوتية ونصية' },
  { id: 'grammar', label: 'قواعد ومعاني' },
  { id: 'vocab', label: 'تدريب على كلماتي' },
];

const SCENARIO_OPTIONS: Array<{ id: TutorScenario; label: string }> = [
  { id: 'free', label: 'محادثة حرة' },
  { id: 'daily', label: 'حياة يومية' },
  { id: 'travel', label: 'السفر والمطار' },
  { id: 'restaurant', label: 'المقهى والمطعم' },
  { id: 'work', label: 'العمل والمقابلات' },
  { id: 'weak_words', label: 'كلماتي الصعبة' },
];

const QUICK_PROMPTS: Record<ChatMode, string[]> = {
  conversation: [
    'Hi! Let us start a friendly voice conversation in English.',
    'Let us practice ordering coffee and breakfast in English.',
    'Ask me 3 simple questions about my day and correct my answers.',
  ],
  grammar: [
    'ما الفرق بين make و do مع أمثلة عملية سهلة؟',
    'اشرح لي استخدام Present Perfect ومتى نستخدمه في الكلام؟',
    'متى نستخدم in و on و at للوقت والمكان؟',
  ],
  vocab: [
    'اختبرني في 3 كلمات من قائمتي المحفوظة في محادثة قصيرة.',
    'كوّن قصة قصيرة باستخدام بعض كلماتي الصعبة.',
    'أعطني جملة إنجليزية لأكملها بكلمة من قائمتي.',
  ],
};

function buildSpokenReplyText(raw: string): string {
  // Strip noisy markdown while keeping natural bilingual or English sentences smooth
  const cleaned = raw
    .replace(/💡\s*تصحيح:/g, 'التصحيح:')
    .replace(/[*_`#>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 880);
}

function extractEnglishSegment(text: string): string {
  const englishMatches = text.match(/[A-Za-z][A-Za-z0-9\s,.'?!:;"-]{2,}/g);
  if (englishMatches && englishMatches.length > 0) {
    return englishMatches.join('. ').slice(0, 750);
  }
  return text.slice(0, 750);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة التسجيل الصوتي.'));
    reader.readAsDataURL(blob);
  });
}

export function AiTutorChat({
  messages,
  onChangeMessages,
  chatMode,
  onChangeChatMode,
  words,
  selectedVoice,
  compact = false,
}: AiTutorChatProps) {
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  // Voice conversation controls
  const [autoSpeakReplies, setAutoSpeakReplies] = useState(true);
  const [tutorRate, setTutorRate] = useState<number>(1.0);
  const [dialect, setDialect] = useState<EnglishDialect>('us');
  const [scenario, setScenario] = useState<TutorScenario>('free');

  // Microphone recording & transcription states
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);

  const weakWords = useMemo(
    () => words.filter((w) => w.needsRepetition || w.status === 'learning').slice(0, 8),
    [words]
  );

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming, isTranscribing]);

  useEffect(() => {
    return () => {
      stopCurrentSpeech();
      if (recordingTimerRef.current !== null) {
        window.clearInterval(recordingTimerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  function speakTutorMessage(msgId: string, fullText: string, options?: { englishOnly?: boolean; rate?: number }) {
    const englishOnly = options?.englishOnly ?? false;
    const textToSpeak = englishOnly
      ? extractEnglishSegment(fullText)
      : buildSpokenReplyText(fullText);

    if (!textToSpeak.trim()) return;

    void speakEnglish({
      text: textToSpeak,
      voice: selectedVoice,
      dialect,
      language: englishOnly ? 'en' : 'bilingual',
      rate: options?.rate ?? tutorRate,
      onStart: () => setSpeakingMsgId(msgId),
      onEnd: () => setSpeakingMsgId((prev) => (prev === msgId ? null : prev)),
      onError: () => setSpeakingMsgId((prev) => (prev === msgId ? null : prev)),
    });
  }

  async function sendMessage(textToSend?: string, fromVoiceInput = false) {
    const cleanText = (textToSend ?? input).trim();
    if (!cleanText || isStreaming) return;

    stopCurrentSpeech();
    setErrorMsg(null);
    if (!textToSend) setInput('');

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: cleanText,
      createdAt: Date.now(),
    };

    const assistantMsgId = `m-${Date.now() + 1}`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMsgId,
      role: 'model',
      text: '',
      createdAt: Date.now() + 1,
    };

    const nextHistory = [...messages, userMsg];
    onChangeMessages([...nextHistory, placeholderAssistant]);
    setIsStreaming(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          chatMode,
          voiceConversation: autoSpeakReplies || fromVoiceInput,
          dialect,
          scenario,
          userWords: words.slice(0, 12).map((w) => ({
            word: w.word,
            arabicMeaning: w.arabicMeaning,
          })),
          userWeakWords: weakWords.map((w) => ({
            word: w.word,
            arabicMeaning: w.arabicMeaning,
          })),
        }),
      });

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'تعذر الرد من المعلم الذكي.');
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('لم يتم فتح قناة البث.');
      }

      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;

          try {
            const parsed = JSON.parse(payload) as { text?: string; error?: string };
            if (parsed.error) {
              throw new Error(parsed.error);
            }
            if (parsed.text) {
              accumulated += parsed.text;
              onChangeMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, text: accumulated } : m
                )
              );
            }
          } catch (innerErr) {
            if (innerErr instanceof Error && innerErr.message !== 'Unexpected end of JSON input') {
              // ignore partial json chunk
            }
          }
        }
      }

      if (!accumulated.trim()) {
        onChangeMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        setErrorMsg('لم يرد المعلم الذكي بنص واضح. حاول إرسال رسالتك مرة أخرى.');
      } else if (autoSpeakReplies || fromVoiceInput) {
        // Speak the AI Tutor's reply aloud automatically for natural voice conversation
        speakTutorMessage(assistantMsgId, accumulated);
      }
    } catch (err) {
      onChangeMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إرسال الرسالة.');
    } finally {
      setIsStreaming(false);
    }
  }

  async function toggleVoiceRecording() {
    if (isStreaming || isTranscribing) return;

    if (isRecording) {
      if (recordingTimerRef.current !== null) {
        window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      setIsRecording(false);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    stopCurrentSpeech();
    setSpeakingMsgId(null);
    setErrorMsg(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('متصفحك لا يدعم التسجيل الصوتي عبر الميكروفون.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeCandidate = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

      const recorder = mimeCandidate
        ? new MediaRecorder(stream, { mimeType: mimeCandidate })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
        }

        const chunks = audioChunksRef.current;
        if (chunks.length === 0) return;

        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 400) {
          setErrorMsg('التسجيل قصير جداً. اضغط على الميكروفون وتحدث بوضوح ثم أوقفه.');
          return;
        }

        setIsTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch('/api/chat/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType }),
          });
          const data = (await res.json()) as { transcript?: string; error?: string };
          if (!res.ok) {
            throw new Error(data.error || 'تعذر فهم الصوت.');
          }
          const spokenText = (data.transcript || '').trim();
          if (!spokenText) {
            setErrorMsg('لم نسمع كلاماً واضحاً. قرّب الميكروفون وتحدث باللغة الإنجليزية أو العربية.');
            return;
          }
          await sendMessage(spokenText, true);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'تعذر تحويل الصوت إلى نص.');
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((sec) => {
          if (sec >= 45) {
            if (recordingTimerRef.current !== null) {
              window.clearInterval(recordingTimerRef.current);
              recordingTimerRef.current = null;
            }
            setIsRecording(false);
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
              mediaRecorderRef.current.stop();
            }
            return sec;
          }
          return sec + 1;
        });
      }, 1000);
    } catch {
      setErrorMsg('يرجى السماح للتطبيق باستخدام الميكروفون للتحدث صوتياً مع المعلم الذكي.');
    }
  }

  return (
    <div
      className={`flex flex-col bg-white dark:bg-slate-900 ${
        compact ? 'h-full' : 'rounded-2xl border border-slate-200 dark:border-slate-800 min-h-[600px]'
      }`}
    >
      {/* Top Toolbar: Mode Switcher + Voice & Dialect Controls */}
      <div className="border-b border-slate-100 dark:border-slate-800 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {MODE_LABELS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeChatMode(m.id)}
                className={`rounded-md px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  chatMode === m.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const next = !autoSpeakReplies;
                setAutoSpeakReplies(next);
                if (!next) {
                  stopCurrentSpeech();
                  setSpeakingMsgId(null);
                }
              }}
              aria-pressed={autoSpeakReplies}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                autoSpeakReplies
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {autoSpeakReplies ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span>{autoSpeakReplies ? 'الرد الصوتي: مفعل' : 'الرد الصوتي: صامت'}</span>
            </button>

            <button
              type="button"
              onClick={() => setTutorRate((r) => (r < 0.9 ? 1.0 : 0.78))}
              title="سرعة صوت المعلم الذكي"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Gauge className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
              <span>{tutorRate < 0.9 ? 'بطيء' : 'عادي'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDialect((d) => (d === 'us' ? 'uk' : 'us'))}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              {dialect === 'us' ? 'أمريكي' : 'بريطاني'}
            </button>

            {speakingMsgId && (
              <button
                type="button"
                onClick={() => {
                  stopCurrentSpeech();
                  setSpeakingMsgId(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>إيقاف الصوت</span>
              </button>
            )}

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  stopCurrentSpeech();
                  setSpeakingMsgId(null);
                  onChangeMessages([]);
                }}
                className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>مسح</span>
              </button>
            )}
          </div>
        </div>

        {/* Conversation Scenario Pills */}
        {chatMode === 'conversation' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 ms-1">
              موضوع المحادثة:
            </span>
            {SCENARIO_OPTIONS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setScenario(sc.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  scenario === sc.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Personal Saved / Weak Words Quick Practice Strip */}
      {words.length > 0 && (
        <div className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-4 py-2 flex items-center gap-2 overflow-x-auto">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
            <BookOpen className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
            <span>درّبني على:</span>
          </span>
          {(weakWords.length > 0 ? weakWords : words.slice(0, 6)).slice(0, 6).map((w) => (
            <button
              key={w.id}
              type="button"
              disabled={isStreaming}
              onClick={() =>
                void sendMessage(
                  `Let us practice using the word "${w.word}" (${w.arabicMeaning}) in a short spoken conversation.`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-en font-semibold text-slate-800 dark:text-slate-200 hover:border-blue-400 dark:hover:border-sky-500 cursor-pointer shrink-0"
            >
              {w.needsRepetition && <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />}
              <span dir="ltr">{w.word}</span>
            </button>
          ))}
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
        {messages.length === 0 ? (
          <div className="py-5 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
              <MessageSquareText className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                المعلم الذكي الصوتي — محادثة وتصحيح فوري
              </h3>
              <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                اضغط على زر <strong>الميكروفون</strong> للتحدث بصوتك بالإنجليزية أو العربية، وسيستمع إليك المعلم الذكي، يصحح أخطاءك، ويرد عليك بالصوت والنص فوراً.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void toggleVoiceRecording()}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-blue-700 transition-colors cursor-pointer"
              >
                <Mic className="h-4 w-4" />
                <span>ابدأ التحدث بالصوت الآن</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              {QUICK_PROMPTS[chatMode].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer text-start"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            const isCurrentlySpeaking = speakingMsgId === msg.id;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-start' : 'items-end'}`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {msg.text ? (
                    <span dir="auto">{msg.text}</span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>يفكر المعلم الذكي...</span>
                    </span>
                  )}
                </div>

                {!isUser && msg.text && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 px-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (isCurrentlySpeaking) {
                          stopCurrentSpeech();
                          setSpeakingMsgId(null);
                        } else {
                          speakTutorMessage(msg.id, msg.text);
                        }
                      }}
                      className={`inline-flex items-center gap-1 text-xs font-semibold cursor-pointer ${
                        isCurrentlySpeaking
                          ? 'text-blue-700 dark:text-sky-400'
                          : 'text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400'
                      }`}
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>{isCurrentlySpeaking ? 'إيقاف النطق' : 'استماع للرد'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        speakTutorMessage(msg.id, msg.text, { englishOnly: true, rate: 0.78 })
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <Gauge className="h-3.5 w-3.5" />
                      <span>إنجليزي بطيء</span>
                    </button>

                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() =>
                        void sendMessage(
                          'اشرح لي رسالتك الأخيرة بالعربية مع ترجمة الجمل المهمة وأعطني مثالاً سهلاً لأجيب به.'
                        )
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-sky-400 cursor-pointer"
                    >
                      <Languages className="h-3.5 w-3.5" />
                      <span>ترجم واشرح بالعربي</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}

        {isTranscribing && (
          <div className="flex items-center gap-2 rounded-xl border border-blue-200 dark:border-sky-900 bg-blue-50/70 dark:bg-sky-950/40 px-3.5 py-2.5 text-xs font-semibold text-blue-800 dark:text-sky-300">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>جارٍ تحويل كلامك إلى نص وإرساله للمعلم الذكي...</span>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mx-4 mb-2 flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Voice Recording Status Banner */}
      {isRecording && (
        <div className="mx-4 mb-2 flex items-center justify-between gap-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2 text-xs font-semibold text-rose-800 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-600 animate-pulse" />
            <span>المعلم يستمع لك الآن ({recordingSeconds} ث) — تحدث ثم اضغط إرسال</span>
          </div>
          <button
            type="button"
            onClick={() => void toggleVoiceRecording()}
            className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
          >
            إرسال الصوت الآن
          </button>
        </div>
      )}

      {/* Composer with Microphone + Text Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="border-t border-slate-200 dark:border-slate-800 p-3 sm:p-4 flex items-end gap-2"
      >
        <button
          type="button"
          onClick={() => void toggleVoiceRecording()}
          disabled={isStreaming || isTranscribing}
          aria-label={isRecording ? 'إيقاف التسجيل وإرسال الصوت' : 'تحدث بالصوت مع المعلم الذكي'}
          title={isRecording ? 'اضغط لإرسال صوتك' : 'تحدث بالصوت مع المعلم الذكي'}
          className={`flex h-10 px-3 shrink-0 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
            isRecording
              ? 'bg-rose-600 text-white hover:bg-rose-700'
              : 'border border-blue-200 dark:border-sky-800 bg-blue-50 dark:bg-sky-950/50 text-blue-700 dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-sky-900/60'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="h-3.5 w-3.5 fill-current" />
              <span className="hidden sm:inline">إيقاف وإرسال</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" />
              <span className="hidden sm:inline">تحدث بصوتك</span>
            </>
          )}
        </button>

        <textarea
          rows={1}
          dir="auto"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void sendMessage();
            }
          }}
          placeholder="اكتب بالإنجليزية أو العربية أو اضغط «تحدث بصوتك»..."
          className="flex-1 resize-none rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
        />

        <button
          type="submit"
          disabled={!input.trim() || isStreaming || isRecording}
          aria-label="إرسال الرسالة"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 transition-colors cursor-pointer"
        >
          {isStreaming ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </form>
    </div>
  );
}
