import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  FileText,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  ExtractedWordCandidate,
  InputMode,
  LEVEL_ARABIC_LABELS,
  POS_ARABIC_LABELS,
  SavedSourceFile,
  VoiceName,
} from '../types/vocab';
import { speakEnglish } from '../utils/audioPlayer';
import {
  compressImageFile,
  formatFileSize,
  prepareDocumentForUpload,
  type PreparedDocumentResult,
} from '../utils/fileCompressor';
import { getAutoWordColorClasses } from '../utils/studyLevel';

const SAMPLE_EXTRACTION_TEXTS: Array<{ label: string; text: string }> = [
  {
    label: 'مقال تقني قصير',
    text: 'Modern artificial intelligence relies on resilient infrastructure and scalable algorithms to process vast datasets efficiently.',
  },
  {
    label: 'محادثة سفر',
    text: 'Excuse me, could you tell me where the boarding gate is? My flight has a brief layover before reaching the final destination.',
  },
  {
    label: 'قائمة كلمات',
    text: 'articulate, collaborate, deadline, milestone, strategy, sustainable, innovative',
  },
];

interface ExtractorViewProps {
  existingWordsLower: Set<string>;
  existingDecks: string[];
  selectedVoice: VoiceName;
  autoColorCards?: boolean;
  subscribersCount: number | null;
  onSaveWords: (candidates: ExtractedWordCandidate[], deckName: string) => number;
  onRecordSavedFile?: (record: Omit<SavedSourceFile, 'id' | 'createdAt'>) => void;
  onGoToFlashcards: () => void;
  onGoToList: () => void;
}

interface CandidateRow extends ExtractedWordCandidate {
  tempId: string;
  selected: boolean;
  alreadySaved: boolean;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف المحدد.'));
    reader.readAsDataURL(file);
  });
}

export function ExtractorView({
  existingWordsLower,
  existingDecks,
  selectedVoice,
  autoColorCards = true,
  subscribersCount,
  onSaveWords,
  onRecordSavedFile,
  onGoToFlashcards,
  onGoToList,
}: ExtractorViewProps) {
  const [mode, setMode] = useState<InputMode>('text');
  const [textInput, setTextInput] = useState('');

  // Image state
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imageCompressionNote, setImageCompressionNote] = useState<string | null>(null);
  const [isCompressingMedia, setIsCompressingMedia] = useState(false);

  // Document / PDF file state
  const [docFile, setDocFile] = useState<File | null>(null);
  const [preparedDoc, setPreparedDoc] = useState<PreparedDocumentResult | null>(null);
  const [docCompressionNote, setDocCompressionNote] = useState<string | null>(null);
  const [preserveFormatting, setPreserveFormatting] = useState(true);

  // Extraction state
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractProgressNote, setExtractProgressNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sourceSummary, setSourceSummary] = useState<string | null>(null);
  const [preservedLayoutText, setPreservedLayoutText] = useState<string | null>(null);
  const [showFormattedPreview, setShowFormattedPreview] = useState(false);
  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [targetDeck, setTargetDeck] = useState('مفردات جديدة');
  const [savedBannerCount, setSavedBannerCount] = useState<number | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  // Allow pasting an image from clipboard when in image mode
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (mode !== 'image') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            handleImageSelected(blob);
            e.preventDefault();
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  });

  async function handleImageSelected(file: File) {
    if (!file.type.startsWith('image/')) {
      setErrorMsg('يرجى اختيار ملف صورة صالح (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 60 * 1024 * 1024) {
      setErrorMsg('حجم الصورة يتجاوز الحد الأقصى المسموح (60 ميجابايت).');
      return;
    }
    setErrorMsg(null);
    setIsCompressingMedia(true);
    try {
      const compressed = await compressImageFile(file);
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
      setImageFile(compressed.file);
      setImagePreviewUrl(URL.createObjectURL(compressed.file));
      setImageCompressionNote(compressed.summaryText);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تجهيز الصورة.');
    } finally {
      setIsCompressingMedia(false);
    }
  }

  async function handleDocSelected(file: File) {
    const allowedExt = ['.txt', '.md', '.csv', '.json', '.pdf', '.docx'];
    const lowerName = file.name.toLowerCase();
    const isAllowed =
      allowedExt.some((ext) => lowerName.endsWith(ext)) ||
      file.type.startsWith('text/') ||
      file.type === 'application/pdf';

    if (!isAllowed) {
      setErrorMsg('نوع الملف غير مدعوم. الصيغ المدعومة: PDF, DOCX, TXT, MD, CSV.');
      return;
    }
    if (file.size > 60 * 1024 * 1024) {
      setErrorMsg('حجم الملف يتجاوز الحد الأقصى المسموح (60 ميجابايت).');
      return;
    }
    setErrorMsg(null);
    setDocFile(file);
    setPreparedDoc(null);
    setDocCompressionNote('جارٍ فحص وضغط الملف تلقائياً...');
    setIsCompressingMedia(true);
    try {
      const prepared = await prepareDocumentForUpload(file);
      setPreparedDoc(prepared);
      setDocCompressionNote(prepared.summaryText);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تجهيز الملف للرفع.');
      setDocCompressionNote(null);
    } finally {
      setIsCompressingMedia(false);
    }
  }

  async function uploadPreparedDocument(prepared: PreparedDocumentResult): Promise<{
    error?: string;
    sourceSummary?: string;
    preservedLayoutText?: string;
    words?: ExtractedWordCandidate[];
  }> {
    const SINGLE_REQUEST_LIMIT = 9 * 1024 * 1024;
    const CHUNK_SIZE = 5 * 1024 * 1024;

    const commonHeaders: Record<string, string> = {
      'Content-Type': 'application/octet-stream',
      'X-File-Name': encodeURIComponent(prepared.fileName),
      'X-Mime-Type': prepared.mimeType,
      'X-Compressed': prepared.isGzipped ? 'gzip' : 'none',
      'X-Preserve-Formatting': preserveFormatting ? 'true' : 'false',
    };

    if (prepared.bytes.byteLength <= SINGLE_REQUEST_LIMIT) {
      const bodySlice = new Uint8Array(prepared.bytes.byteLength);
      bodySlice.set(prepared.bytes);
      const response = await fetch('/api/extract-vocab-file', {
        method: 'POST',
        headers: commonHeaders,
        body: bodySlice.buffer,
      });
      const data = (await response.json()) as {
        error?: string;
        sourceSummary?: string;
        preservedLayoutText?: string;
        words?: ExtractedWordCandidate[];
      };
      if (!response.ok) {
        throw new Error(data.error || 'حدث خطأ أثناء تحليل الملف بالذكاء الاصطناعي.');
      }
      return data;
    }

    // Chunked upload for large files (> 9MB after compression, up to 60MB)
    const uploadId = crypto.randomUUID();
    const total = prepared.bytes.byteLength;
    let offset = 0;

    while (offset < total) {
      const end = Math.min(total, offset + CHUNK_SIZE);
      const chunkSlice = prepared.bytes.slice(offset, end);
      const pct = Math.min(99, Math.round((end / total) * 100));
      setExtractProgressNote(`جارٍ رفع الملف المضغوط (${pct}%)...`);

      const chunkRes = await fetch('/api/extract-vocab-chunk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Upload-Id': uploadId,
        },
        body: chunkSlice.buffer,
      });
      const chunkData = (await chunkRes.json()) as { error?: string };
      if (!chunkRes.ok) {
        throw new Error(chunkData.error || 'تعذر رفع جزء من الملف.');
      }
      offset = end;
    }

    setExtractProgressNote('اكتمل الرفع! جارٍ استخراج الكلمات بالذكاء الاصطناعي...');
    const finalRes = await fetch('/api/extract-vocab-file', {
      method: 'POST',
      headers: {
        ...commonHeaders,
        'X-Upload-Id': uploadId,
      },
    });
    const data = (await finalRes.json()) as {
      error?: string;
      sourceSummary?: string;
      preservedLayoutText?: string;
      words?: ExtractedWordCandidate[];
    };
    if (!finalRes.ok) {
      throw new Error(data.error || 'حدث خطأ أثناء تحليل الملف بالذكاء الاصطناعي.');
    }
    return data;
  }

  async function handleExtract() {
    setErrorMsg(null);
    setSavedBannerCount(null);
    setExtractProgressNote(null);
    setIsExtracting(true);

    try {
      let data: {
        error?: string;
        sourceSummary?: string;
        preservedLayoutText?: string;
        words?: ExtractedWordCandidate[];
      };

      if (mode === 'text') {
        if (!textInput.trim()) {
          throw new Error('يرجى كتابة أو لصق نص أو كلمات إنجليزية أولاً.');
        }
        const response = await fetch('/api/extract-vocab', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'text', text: textInput.trim() }),
        });
        data = (await response.json()) as typeof data;
        if (!response.ok) {
          throw new Error(data.error || 'حدث خطأ أثناء تحليل المحتوى بالذكاء الاصطناعي.');
        }
      } else if (mode === 'image') {
        if (!imageFile) {
          throw new Error('يرجى اختيار أو لصق صورة تحتوي على كلمات إنجليزية.');
        }
        const base64Data = await fileToBase64(imageFile);
        const response = await fetch('/api/extract-vocab', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'image',
            fileName: imageFile.name,
            mimeType: imageFile.type,
            base64Data,
          }),
        });
        data = (await response.json()) as typeof data;
        if (!response.ok) {
          throw new Error(data.error || 'حدث خطأ أثناء تحليل الصورة بالذكاء الاصطناعي.');
        }
      } else {
        if (!docFile) {
          throw new Error('يرجى اختيار ملف أولاً.');
        }
        const prepared = preparedDoc || (await prepareDocumentForUpload(docFile));
        data = await uploadPreparedDocument(prepared);
      }

      const rows: CandidateRow[] = (data.words ?? []).map((w, idx) => {
        const alreadySaved = existingWordsLower.has(w.word.trim().toLowerCase());
        return {
          ...w,
          tempId: `${Date.now()}-${idx}`,
          selected: !alreadySaved,
          alreadySaved,
        };
      });

      setSourceSummary(data.sourceSummary || null);
      setPreservedLayoutText(
        preserveFormatting && data.preservedLayoutText ? data.preservedLayoutText : null
      );
      setShowFormattedPreview(false);
      setCandidates(rows);

      if (rows.length > 0 && onRecordSavedFile) {
        const cleanSnippet = textInput.trim().replace(/\s+/g, ' ');
        const title =
          mode === 'text'
            ? `نص: ${cleanSnippet.slice(0, 48)}${cleanSnippet.length > 48 ? '...' : ''}`
            : mode === 'image'
              ? imageFile?.name || 'صورة مستخرجة'
              : docFile?.name || 'ملف مستخرج';
        const fileSizeBytes =
          mode === 'image' ? imageFile?.size : mode === 'file' ? docFile?.size : undefined;

        onRecordSavedFile({
          title,
          mode,
          ...(fileSizeBytes !== undefined ? { fileSizeBytes } : {}),
          sourceSummary: data.sourceSummary || `تم استخراج ${rows.length} كلمة`,
          preservedLayoutText:
            preserveFormatting && data.preservedLayoutText
              ? data.preservedLayoutText.slice(0, 3500)
              : mode === 'text'
                ? cleanSnippet.slice(0, 2000)
                : undefined,
          wordsCount: rows.length,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر استخراج الكلمات.');
    } finally {
      setIsExtracting(false);
      setExtractProgressNote(null);
    }
  }

  function toggleSelect(tempId: string) {
    setCandidates((prev) =>
      prev.map((c) => (c.tempId === tempId ? { ...c, selected: !c.selected } : c))
    );
  }

  function updateMeaning(tempId: string, newMeaning: string) {
    setCandidates((prev) =>
      prev.map((c) => (c.tempId === tempId ? { ...c, arabicMeaning: newMeaning } : c))
    );
  }

  function removeCandidate(tempId: string) {
    setCandidates((prev) => prev.filter((c) => c.tempId !== tempId));
  }

  function handleSaveSelected() {
    const selected = candidates.filter((c) => c.selected && c.word.trim() && c.arabicMeaning.trim());
    if (selected.length === 0) {
      setErrorMsg('يرجى تحديد كلمة واحدة على الأقل تحتوي على معنى عربي لحفظها.');
      return;
    }
    const cleanDeck = targetDeck.trim() || 'مفردات عامة';
    const addedCount = onSaveWords(selected, cleanDeck);
    setSavedBannerCount(addedCount);
    setCandidates([]);
    setSourceSummary(null);
    setPreservedLayoutText(null);
    setShowFormattedPreview(false);
  }

  const selectedCount = candidates.filter((c) => c.selected).length;

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6">
      {/* Editorial Intro Header */}
      <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            استخراج الكلمات الإنجليزية بالذكاء الاصطناعي
          </h1>
          <p className="mt-2 text-base leading-relaxed text-slate-600 dark:text-slate-400">
            أضف كلماتك بكتابة نص أو رفع صورة أو مستند، وسيقوم التطبيق مجاناً باستخراج المفردات مع
            ترجمتها للعربية ونطقها الصوتي وجمل الأمثلة لحفظها في بطاقاتك.
          </p>
        </div>
        {subscribersCount !== null && (
          <div className="shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-center tabular-nums">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">المشتركون بالتطبيق</p>
            <p className="mt-0.5 text-xl font-bold text-slate-900 dark:text-white">{subscribersCount}</p>
          </div>
        )}
      </div>

      {/* Saved Success Feedback Banner */}
      {savedBannerCount !== null && (
        <div
          role="status"
          className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/35 px-5 py-4"
        >
          <div className="flex items-center gap-3 text-emerald-900 dark:text-emerald-200">
            <Check className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="text-sm font-semibold">
                {savedBannerCount > 0
                  ? `تم حفظ ${savedBannerCount} كلمة جديدة في قائمتك بنجاح.`
                  : 'جميع الكلمات المحددة محفوظة مسبقاً في قائمتك.'}
              </p>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                يمكنك البدء فوراً بالتدرب عليها في البطاقات التعليمية أو مراجعة القائمة.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onGoToList}
              className="rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              عرض القائمة
            </button>
            <button
              type="button"
              onClick={onGoToFlashcards}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              ابدأ بالبطاقات الآن
            </button>
          </div>
        </div>
      )}

      {/* Two-zone Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Input Zone (5 cols on desktop) */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
          {/* Segmented Input Mode Tabs */}
          <div
            role="tablist"
            aria-label="طريقة إدخال الكلمات"
            className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 mb-5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'text'}
              onClick={() => {
                setMode('text');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs sm:text-sm transition-all cursor-pointer whitespace-nowrap ${
                mode === 'text'
                  ? 'bg-white dark:bg-slate-950 text-slate-950 dark:text-white shadow-xs font-extrabold'
                  : 'text-slate-700 dark:text-slate-200 font-bold hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <TypeIcon className="h-4 w-4 shrink-0" />
              <span>كتابة نص</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'image'}
              onClick={() => {
                setMode('image');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs sm:text-sm transition-all cursor-pointer whitespace-nowrap ${
                mode === 'image'
                  ? 'bg-white dark:bg-slate-950 text-slate-950 dark:text-white shadow-xs font-extrabold'
                  : 'text-slate-700 dark:text-slate-200 font-bold hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <ImageIcon className="h-4 w-4 shrink-0" />
              <span>صورة</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'file'}
              onClick={() => {
                setMode('file');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs sm:text-sm transition-all cursor-pointer whitespace-nowrap ${
                mode === 'file'
                  ? 'bg-white dark:bg-slate-950 text-slate-950 dark:text-white shadow-xs font-extrabold'
                  : 'text-slate-700 dark:text-slate-200 font-bold hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <FileText className="h-4 w-4 shrink-0" />
              <span>ملف / PDF</span>
            </button>
          </div>

          {/* Mode 1: Text Input */}
          {mode === 'text' && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="vocab-text-input"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2"
                >
                  اكتب كلمات إنجليزية أو الصق فقرة أو مقالاً
                </label>
                <textarea
                  id="vocab-text-input"
                  dir="ltr"
                  rows={7}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="Example: resilient, paradigm shift, articulate... or paste any English paragraph here."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 px-3.5 py-3 text-sm font-en text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-600 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
                />
              </div>

              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">أو جرّب نموذجاً جاهزاً:</p>
                <div className="flex flex-wrap gap-2">
                  {SAMPLE_EXTRACTION_TEXTS.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => setTextInput(sample.text)}
                      className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-300 hover:bg-blue-50/60 dark:hover:bg-sky-950/40 hover:text-blue-800 dark:hover:text-sky-300 transition-colors cursor-pointer"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Mode 2: Image Input */}
          {mode === 'image' && (
            <div className="space-y-4">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImageSelected(file);
                }}
              />

              {!imagePreviewUrl ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleImageSelected(file);
                  }}
                  onClick={() => imageInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') imageInputRef.current?.click();
                  }}
                  className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 px-6 py-10 text-center hover:border-blue-500 hover:bg-blue-50/30 dark:hover:bg-sky-950/20 transition-colors cursor-pointer"
                >
                  <Upload className="h-8 w-8 text-slate-400 mb-3" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    اضغط لاختيار صورة أو اسحبها إلى هنا
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    صورة كتاب، صفحة، سبورة، أو لقطة شاشة (حتى 60 ميجابايت — يتم ضغطها تلقائياً لتناسب الاستخراج)
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="relative overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
                    <img
                      src={imagePreviewUrl}
                      alt="معاينة الصورة المرفوعة لاستخراج الكلمات"
                      referrerPolicy="no-referrer"
                      className="max-h-64 w-full object-contain mx-auto"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span className="truncate max-w-[220px]" dir="ltr">
                      {imageFile?.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
                        setImageFile(null);
                        setImagePreviewUrl(null);
                        setImageCompressionNote(null);
                      }}
                      className="text-red-600 dark:text-rose-400 hover:text-red-700 font-medium cursor-pointer"
                    >
                      إزالة الصورة
                    </button>
                  </div>
                  {imageCompressionNote && (
                    <p className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/35 px-3 py-1.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                      {imageCompressionNote}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Mode 3: PDF & Document File Input */}
          {mode === 'file' && (
            <div className="space-y-4">
              <input
                ref={docInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md,.csv,.json,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleDocSelected(file);
                }}
              />

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleDocSelected(file);
                }}
                onClick={() => docInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') docInputRef.current?.click();
                }}
                className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 px-6 py-10 text-center hover:border-blue-500 hover:bg-blue-50/30 dark:hover:bg-sky-950/20 transition-colors cursor-pointer"
              >
                <FileText className="h-8 w-8 text-blue-600 dark:text-sky-400 mb-3" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  ارفع ملف PDF أو مستنداً أو اسحبه إلى هنا
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  يدعم قراءة ملفات PDF مجاناً بالإضافة إلى DOCX و TXT و CSV (حتى 60 ميجابايت مع ضغط تلقائي)
                </p>
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveFormatting}
                  onChange={(e) => setPreserveFormatting(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                />
                <span>
                  الحفاظ على تنسيق ملف PDF وترتيب الجداول والعناوين والقوائم أثناء استخراج الكلمات
                </span>
              </label>

              {docFile && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 text-blue-600 dark:text-sky-400 shrink-0" />
                      {(docFile.type === 'application/pdf' ||
                        docFile.name.toLowerCase().endsWith('.pdf')) && (
                        <span className="rounded bg-blue-100 dark:bg-sky-950/60 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 dark:text-sky-300 shrink-0">
                          PDF
                        </span>
                      )}
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate" dir="ltr">
                        {docFile.name}
                      </span>
                      <span className="text-slate-400 shrink-0 tabular-nums">
                        ({formatFileSize(docFile.size)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDocFile(null);
                        setPreparedDoc(null);
                        setDocCompressionNote(null);
                      }}
                      className="text-red-600 dark:text-rose-400 hover:text-red-700 font-medium shrink-0 ms-2 cursor-pointer"
                    >
                      إزالة
                    </button>
                  </div>
                  {docCompressionNote && (
                    <p className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/35 px-3 py-1.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                      {docCompressionNote}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Error Feedback */}
          {errorMsg && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-3 text-xs sm:text-sm text-red-800 dark:text-red-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Primary Action */}
          <button
            type="button"
            onClick={handleExtract}
            disabled={isExtracting || isCompressingMedia}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-400 cursor-pointer"
          >
            {isCompressingMedia ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>جارٍ ضغط وتجهيز الملف...</span>
              </>
            ) : isExtracting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{extractProgressNote || 'جارٍ تحليل المحتوى واستخراج الكلمات...'}</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>استخراج الكلمات ومعانيها</span>
              </>
            )}
          </button>
        </div>

        {/* Output / Review Zone (7 cols on desktop) */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
          {candidates.length === 0 && !isExtracting && (
            <div className="flex flex-col items-center justify-center py-14 text-center px-4">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <Sparkles className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                منطقة مراجعة الكلمات المستخرجة
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                عند الضغط على «استخراج الكلمات ومعانيها»، ستظهر هنا قائمة المفردات مع الترجمة
                العربية والنطق الصوتي ومثال تطبيقي لتراجعها قبل الحفظ.
              </p>
            </div>
          )}

          {isExtracting && (
            <div className="flex flex-col items-center justify-center py-16 text-center px-4">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600 mb-3" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                يتم الآن قراءة المحتوى واستخراج المفردات مجاناً...
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                تجهيز المعاني العربية، الرموز الصوتية IPA، وجمل الأمثلة
              </p>
            </div>
          )}

          {candidates.length > 0 && !isExtracting && (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    الكلمات المستخرجة ({candidates.length})
                  </h2>
                  {sourceSummary && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{sourceSummary}</p>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs">
                  {preservedLayoutText && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowFormattedPreview((v) => !v)}
                        className="font-medium text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 hover:underline cursor-pointer"
                      >
                        {showFormattedPreview ? 'إخفاء التنسيق الأصلي' : 'عرض التنسيق الأصلي'}
                      </button>
                      <span className="text-slate-300 dark:text-slate-700">|</span>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setCandidates((prev) => prev.map((c) => ({ ...c, selected: true })))
                    }
                    className="font-medium text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    تحديد الكل
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <button
                    type="button"
                    onClick={() =>
                      setCandidates((prev) => prev.map((c) => ({ ...c, selected: false })))
                    }
                    className="font-medium text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                  >
                    إلغاء التحديد
                  </button>
                </div>
              </div>

              {showFormattedPreview && preservedLayoutText && (
                <div className="my-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3.5">
                  <p className="mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    مقتطف من بنية وتنسيق المستند الأصلي:
                  </p>
                  <pre
                    dir="auto"
                    className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-slate-700 dark:text-slate-300"
                  >
                    {preservedLayoutText}
                  </pre>
                </div>
              )}

              {/* Candidate List */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto my-2 pe-1">
                {candidates.map((item) => {
                  const colors = getAutoWordColorClasses(autoColorCards, item.level, 'learning');
                  return (
                    <div
                      key={item.tempId}
                      className={`py-4 transition-opacity ${
                        item.selected ? 'opacity-100' : 'opacity-55'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={() => toggleSelect(item.tempId)}
                          aria-label={`تحديد كلمة ${item.word}`}
                          className="mt-1.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600 cursor-pointer shrink-0"
                        />

                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-baseline gap-2.5">
                              <span
                                dir="ltr"
                                className={`font-en text-lg font-bold ${colors.wordClass}`}
                              >
                                {item.word}
                              </span>
                              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                                {item.phonetic}
                              </span>
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                {POS_ARABIC_LABELS[item.partOfSpeech]} · {LEVEL_ARABIC_LABELS[item.level]}
                              </span>
                              {item.alreadySaved && (
                                <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                                  · محفوظة مسبقاً
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  speakEnglish({
                                    text: item.word,
                                    voice: selectedVoice,
                                    onStart: () => setSpeakingId(item.tempId),
                                    onEnd: () => setSpeakingId(null),
                                    onError: () => setSpeakingId(null),
                                  })
                                }
                                aria-label={`نطق كلمة ${item.word}`}
                                className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                  speakingId === item.tempId
                                    ? 'border-blue-600 bg-blue-50 dark:bg-sky-950/50 text-blue-700 dark:text-sky-300'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                                }`}
                              >
                                <Volume2 className="h-3.5 w-3.5" />
                                <span>نطق</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => removeCandidate(item.tempId)}
                                aria-label={`حذف ${item.word} من النتائج`}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Editable Arabic Meaning */}
                          <div className="mt-2">
                            <input
                              type="text"
                              value={item.arabicMeaning}
                              onChange={(e) => updateMeaning(item.tempId, e.target.value)}
                              aria-label={`المعنى العربي لكلمة ${item.word}`}
                              className={`w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 py-1.5 text-sm font-semibold focus:border-blue-600 focus:bg-white dark:focus:bg-slate-950 focus:outline-none ${colors.meaningClass}`}
                            />
                          </div>

                          {item.exampleEn && (
                            <div className="mt-2 text-xs space-y-0.5">
                              <p dir="ltr" className={`font-en text-left ${colors.exampleEnClass}`}>
                                {item.exampleEn}
                              </p>
                              {item.exampleAr && <p className={colors.exampleArClass}>{item.exampleAr}</p>}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Save Footer */}
              <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="flex-1">
                  <label
                    htmlFor="target-deck-input"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    حفظ في مجموعة:
                  </label>
                  <input
                    id="target-deck-input"
                    list="existing-decks-list"
                    type="text"
                    value={targetDeck}
                    onChange={(e) => setTargetDeck(e.target.value)}
                    placeholder="مثال: كلمات العمل، السفر، القراءة..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
                  />
                  <datalist id="existing-decks-list">
                    {existingDecks.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>

                <button
                  type="button"
                  onClick={handleSaveSelected}
                  disabled={selectedCount === 0}
                  className="rounded-lg bg-slate-900 dark:bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  حفظ المحدد في القائمة ({selectedCount})
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
