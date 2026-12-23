import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  FileUp,
  AudioLines,
  Copy,
  Check,
  Volume2,
  Loader2,
  Download,
  AlertCircle,
  X,
  ArrowRight,
  ArrowLeftRight,
  ExternalLink,
} from 'lucide-react';
import { Header, type WorkspaceTab } from './components/Header';
import { VoiceRecorderButton } from './components/VoiceRecorderButton';
import { ComparisonPanel } from './components/ComparisonPanel';
import { InterlinearPanel } from './components/InterlinearPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { LatvianInteractiveText } from './components/LatvianInteractiveText';
import {
  ENGINE_CONFIGS,
  SAMPLE_PHRASES_BY_DIRECTION,
  STYLE_OPTIONS,
  buildComparisonReportText,
  countWords,
  downloadTextFile,
  getDirectionMeta,
} from './constants/engines';
import { retryFailedEnginesInBrowser } from './utils/browserTranslators';
import type {
  EngineId,
  EngineResult,
  HistoryItem,
  TranslateResponse,
  TranslationDirection,
  TranslationStyle,
} from './types/translator';

const HISTORY_KEY = 'skaidri_translation_history_v1';
const MAX_HISTORY = 40;
const MAX_CHARS = 12000;

interface ProviderStatusMap {
  [key: string]: { configured: boolean; note: string };
}

function loadHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as HistoryItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_HISTORY).map((item) => ({
      ...item,
      direction: item.direction === 'lv-ru' ? 'lv-ru' : 'ru-lv',
    }));
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('translate');
  const [direction, setDirection] = useState<TranslationDirection>('ru-lv');
  const [sourceText, setSourceText] = useState('');
  const [sourceInspectMode, setSourceInspectMode] = useState(false);
  const [style, setStyle] = useState<TranslationStyle>('neutral');
  const [enabledEngines, setEnabledEngines] = useState<EngineId[]>(
    ENGINE_CONFIGS.filter((e) => e.defaultEnabled).map((e) => e.id)
  );
  const [providerStatus, setProviderStatus] = useState<ProviderStatusMap>({});

  const [isTranslating, setIsTranslating] = useState(false);
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [isImportingFile, setIsImportingFile] = useState(false);
  const [importMeta, setImportMeta] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [response, setResponse] = useState<TranslateResponse | null>(null);
  const [activeEngineId, setActiveEngineId] = useState<EngineId | 'composite' | null>(null);
  const [activeTranslation, setActiveTranslation] = useState('');
  const [activeEngineName, setActiveEngineName] = useState('');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isPlayingTts, setIsPlayingTts] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory());

  const docInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const dirMeta = getDirectionMeta(direction);
  const samplePhrases = SAMPLE_PHRASES_BY_DIRECTION[direction];

  useEffect(() => {
    let active = true;
    fetch('/api/providers')
      .then((res) => res.json())
      .then((data: { providers?: ProviderStatusMap }) => {
        if (active && data.providers) setProviderStatus(data.providers);
      })
      .catch(() => {
        // Non-fatal: defaults remain usable
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const toggleEngine = (id: EngineId) => {
    setEnabledEngines((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectDirection = (next: TranslationDirection) => {
    if (next === direction) return;
    setDirection(next);
    setSourceInspectMode(false);
    setResponse(null);
    setActiveEngineId(null);
    setActiveTranslation('');
    setActiveEngineName('');
    setErrorMsg(null);
  };

  const handleSwapDirection = () => {
    const nextDir: TranslationDirection = direction === 'ru-lv' ? 'lv-ru' : 'ru-lv';
    setDirection(nextDir);
    setSourceInspectMode(false);
    if (activeTranslation.trim()) {
      setSourceText(activeTranslation.trim().slice(0, MAX_CHARS));
      setImportMeta(null);
    }
    setResponse(null);
    setActiveEngineId(null);
    setActiveTranslation('');
    setActiveEngineName('');
    setErrorMsg(null);
  };

  const applyResponse = (data: TranslateResponse, saveToHistory = true) => {
    const safeData: TranslateResponse = {
      ...data,
      direction: data.direction === 'lv-ru' ? 'lv-ru' : 'ru-lv',
    };
    setResponse(safeData);
    setDirection(safeData.direction);

    const firstOk = safeData.results.find((r) => r.status === 'ok' && r.translation.trim().length > 0);
    if (safeData.analysis) {
      setActiveEngineId(safeData.analysis.winnerId);
      setActiveTranslation(safeData.analysis.winnerTranslation);
      setActiveEngineName(safeData.analysis.winnerName);
    } else if (firstOk) {
      setActiveEngineId(firstOk.id);
      setActiveTranslation(firstOk.translation);
      setActiveEngineName(firstOk.name);
    } else {
      setActiveEngineId(null);
      setActiveTranslation('');
      setActiveEngineName('');
    }

    if (saveToHistory && (safeData.analysis || firstOk)) {
      const winnerScore = safeData.analysis
        ? safeData.analysis.scores.find((s) => s.id === safeData.analysis?.winnerId)?.overallScore ?? null
        : null;
      const entry: HistoryItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: safeData.timestamp,
        direction: safeData.direction,
        sourceText: safeData.sourceText,
        style: safeData.style,
        winnerName: safeData.analysis?.winnerName || firstOk?.name || 'Перевод',
        winnerTranslation: safeData.analysis?.winnerTranslation || firstOk?.translation || '',
        winnerScore,
        engineCount: safeData.results.filter((r) => r.status === 'ok').length,
        response: safeData,
      };
      setHistory((prev) => [entry, ...prev].slice(0, MAX_HISTORY));
    }
  };

  const handleTranslate = async () => {
    const trimmed = sourceText.trim();
    if (!trimmed) {
      setErrorMsg(`Введите текст (${dirMeta.sourceName.toLowerCase()}), надиктуйте голосом или загрузите документ.`);
      return;
    }
    if (enabledEngines.length === 0) {
      setErrorMsg('Выберите хотя бы один сервис перевода.');
      return;
    }

    setErrorMsg(null);
    setIsTranslating(true);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          direction,
          style,
          engines: enabledEngines,
        }),
      });
      const data = (await res.json()) as TranslateResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Не удалось выполнить перевод.');
      }

      applyResponse(data, true);
      setIsTranslating(false);

      const recovered = await retryFailedEnginesInBrowser(trimmed, direction, data.results);
      if (recovered.length > 0) {
        const recMap = new Map<EngineId, EngineResult>(recovered.map((r) => [r.id, r]));
        const mergedResults = data.results.map((r) => recMap.get(r.id) ?? r);
        const intermediate: TranslateResponse = { ...data, results: mergedResults };
        applyResponse(intermediate, false);
        await reanalyzeResults(mergedResults, trimmed, direction, style);
      }
      return;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка соединения с сервером.');
    } finally {
      setIsTranslating(false);
    }
  };

  const reanalyzeResults = async (
    updatedResults: EngineResult[],
    srcText: string,
    dir: TranslationDirection,
    st: TranslationStyle
  ) => {
    setIsReanalyzing(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceText: srcText,
          direction: dir,
          style: st,
          results: updatedResults,
        }),
      });
      const data = (await res.json()) as {
        analysis?: TranslateResponse['analysis'];
        analysisError?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Не удалось пересчитать сравнение.');
      }
      const next: TranslateResponse = {
        sourceText: srcText,
        direction: dir,
        style: st,
        results: updatedResults,
        analysis: data.analysis ?? null,
        analysisError: data.analysisError,
        timestamp: Date.now(),
      };
      applyResponse(next, true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка пересчёта оценки.');
    } finally {
      setIsReanalyzing(false);
    }
  };

  const handleAddManualAndReanalyze = async (id: EngineId, name: string, translation: string) => {
    if (!response) return;
    const entry: EngineResult = {
      id,
      name,
      status: 'ok',
      translation,
      note: 'Добавлено вручную для сравнения',
      isManual: true,
    };
    const nextResults = [...response.results];
    const existingIdx = nextResults.findIndex((r) => r.id === id);
    if (existingIdx >= 0 && id !== 'manual') {
      nextResults[existingIdx] = entry;
    } else {
      nextResults.push(entry);
    }
    await reanalyzeResults(nextResults, response.sourceText, response.direction, response.style);
  };

  const handleReanalyze = async () => {
    if (!response) return;
    await reanalyzeResults(response.results, response.sourceText, response.direction, response.style);
  };

  const handleImportFile = async (file: File) => {
    setErrorMsg(null);
    setImportMeta(null);
    setIsImportingFile(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/extract-document', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as {
        text?: string;
        fileName?: string;
        method?: string;
        truncated?: boolean;
        error?: string;
      };
      if (!res.ok || !data.text) {
        throw new Error(data.error || 'Не удалось извлечь текст из файла.');
      }
      setSourceText(data.text);
      setImportMeta(
        `${data.fileName || file.name} · ${data.method || 'Импорт'}${
          data.truncated ? ` · обрезано до ${MAX_CHARS} символов` : ''
        }`
      );
      setActiveTab('translate');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка чтения файла.');
    } finally {
      setIsImportingFile(false);
    }
  };

  const handleImportAudioFile = async (file: File) => {
    setErrorMsg(null);
    setImportMeta(null);
    setIsImportingFile(true);
    try {
      const formData = new FormData();
      formData.append('audio', file);
      formData.append('lang', dirMeta.sourceLangCode);
      const res = await fetch('/api/transcribe', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        throw new Error(data.error || 'Не удалось расшифровать аудиофайл.');
      }
      setSourceText((prev) => (prev.trim() ? `${prev.trim()}\n\n${data.text}` : data.text || ''));
      setImportMeta(`${file.name} · Расшифровка речи (${dirMeta.sourceShort})`);
      setActiveTab('translate');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка расшифровки аудиофайла.');
    } finally {
      setIsImportingFile(false);
    }
  };

  const handleDocInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleImportFile(file);
    e.target.value = '';
  };

  const handleAudioInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleImportAudioFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|webm|flac|aac)$/i.test(file.name)) {
      void handleImportAudioFile(file);
    } else {
      void handleImportFile(file);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      setErrorMsg('Браузер не разрешил доступ к буферу обмена.');
    }
  };

  const handleSpeak = async (text: string, lang: 'ru' | 'lv') => {
    if (!text.trim()) return;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setIsPlayingTts(true);
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.slice(0, 1200), lang }),
      });
      if (!res.ok) throw new Error('TTS unavailable');
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (!data.audioBase64) throw new Error('Empty audio');
      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => setIsPlayingTts(false);
      audio.onerror = () => setIsPlayingTts(false);
      await audio.play();
    } catch {
      try {
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(text.slice(0, 800));
          utter.lang = lang === 'ru' ? 'ru-RU' : 'lv-LV';
          utter.onend = () => setIsPlayingTts(false);
          utter.onerror = () => setIsPlayingTts(false);
          window.speechSynthesis.speak(utter);
          return;
        }
      } catch {
        // Ignore
      }
      setIsPlayingTts(false);
      setErrorMsg('Не удалось озвучить текст.');
    }
  };

  const handleReset = () => {
    setSourceText('');
    setSourceInspectMode(false);
    setImportMeta(null);
    setErrorMsg(null);
    setResponse(null);
    setActiveEngineId(null);
    setActiveTranslation('');
    setActiveEngineName('');
    setActiveTab('translate');
  };

  const handleRestoreHistory = (item: HistoryItem) => {
    const dir: TranslationDirection = item.direction === 'lv-ru' ? 'lv-ru' : 'ru-lv';
    setDirection(dir);
    setSourceText(item.sourceText);
    setStyle(item.style);
    setImportMeta(null);
    setErrorMsg(null);
    applyResponse({ ...item.response, direction: dir }, false);
    setActiveTab('translate');
  };

  const winnerScoreObj =
    response?.analysis && activeEngineId && activeEngineId !== 'composite'
      ? response.analysis.scores.find((s) => s.id === activeEngineId)
      : response?.analysis
        ? response.analysis.scores.find((s) => s.id === response.analysis?.winnerId)
        : undefined;

  const okCount = response?.results.filter((r) => r.status === 'ok').length ?? 0;
  const interlinearSentences = response?.analysis?.interlinear ?? [];
  const sourceWords = countWords(sourceText);

  const activeResponseDir: TranslationDirection = response?.direction || direction;
  const activeResponseDirMeta = getDirectionMeta(activeResponseDir);

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#000000]">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onReset={handleReset}
        comparisonCount={okCount}
        interlinearCount={interlinearSentences.length}
        historyCount={history.length}
      />

      <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {errorMsg && (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-3 px-4 py-3.5 text-[15px] font-medium text-[#7F1D1D] bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              aria-label="Закрыть сообщение"
              className="p-0.5 text-[#7F1D1D] hover:text-[#000000]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeTab === 'translate' && (
          <div className="space-y-6">
            {/* Title + Direction Switcher Row */}
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
              <div>
                <h1 className="text-[28px] sm:text-[34px] font-bold tracking-tight text-[#000000] text-balance leading-tight">
                  Перевод {dirMeta.sourceNameGen} на {dirMeta.targetNameAcc}
                </h1>
                <p className="mt-1.5 text-[15px] text-[#3A3A3A]">
                  Одновременный запрос к Google, Microsoft, MyMemory, Lingva, Gemini AI и ручная проверка в Hugo.lv и Яндекс с подстрочным разбором.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div
                  role="group"
                  aria-label="Направление перевода"
                  className="inline-flex items-center gap-0.5 p-1 bg-[#EBEBE6] border border-[#BFBFB8] rounded-lg"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectDirection('ru-lv')}
                    className={`px-3.5 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                      direction === 'ru-lv'
                        ? 'bg-[#FFFFFF] text-[#000000] shadow-xs'
                        : 'text-[#3A3A3A] hover:text-[#000000]'
                    }`}
                  >
                    Русский → Латышский
                  </button>
                  <button
                    type="button"
                    onClick={handleSwapDirection}
                    title="Поменять языки местами (и перенести перевод в поле ввода)"
                    aria-label="Поменять языки местами"
                    className="p-2 text-[#7A1424] hover:bg-[#FFFFFF] rounded-md transition-colors shrink-0"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectDirection('lv-ru')}
                    className={`px-3.5 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                      direction === 'lv-ru'
                        ? 'bg-[#FFFFFF] text-[#000000] shadow-xs'
                        : 'text-[#3A3A3A] hover:text-[#000000]'
                    }`}
                  >
                    Латышский → Русский
                  </button>
                </div>
              </div>
            </div>

            {/* Dual-Pane Translation Workbench */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
              {/* LEFT: Source Input */}
              <section
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex flex-col bg-[#FFFFFF] rounded-xl border transition-colors min-h-[380px] ${
                  isDragging
                    ? 'border-[#7A1424] border-2 bg-[#F9EBEF]/30'
                    : 'border-[#BFBFB8]'
                }`}
              >
                <div className="px-5 py-3.5 border-b border-[#BFBFB8] flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-[#000000] flex items-center gap-2 min-w-0">
                    <span className="whitespace-nowrap">
                      {dirMeta.sourceName} ({dirMeta.sourceShort})
                    </span>
                    {importMeta && (
                      <>
                        <span aria-hidden="true" className="text-[#4A4A4A] font-normal">·</span>
                        <span className="font-medium text-[#3A3A3A] truncate max-w-[180px]" title={importMeta}>
                          {importMeta}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {direction === 'lv-ru' && sourceText.trim().length > 0 && (
                      <div
                        role="group"
                        aria-label="Режим латышского поля ввода"
                        className="inline-flex items-center gap-0.5 p-0.5 bg-[#EBEBE6] border border-[#BFBFB8] rounded-md"
                      >
                        <button
                          type="button"
                          onClick={() => setSourceInspectMode(false)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                            !sourceInspectMode
                              ? 'bg-[#FFFFFF] text-[#000000] shadow-xs'
                              : 'text-[#3A3A3A] hover:text-[#000000]'
                          }`}
                        >
                          Правка
                        </button>
                        <button
                          type="button"
                          onClick={() => setSourceInspectMode(true)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                            sourceInspectMode
                              ? 'bg-[#FFFFFF] text-[#7A1424] shadow-xs'
                              : 'text-[#3A3A3A] hover:text-[#000000]'
                          }`}
                        >
                          Словарь
                        </button>
                      </div>
                    )}
                    <span className="font-mono text-sm text-[#3A3A3A] tabular-nums whitespace-nowrap">
                      {sourceWords} сл. · {sourceText.length}/{MAX_CHARS}
                    </span>
                  </div>
                </div>

                <div className="relative flex-1 flex flex-col">
                  {direction === 'lv-ru' && sourceInspectMode && sourceText.trim().length > 0 ? (
                    <div className="flex-1 w-full p-5 bg-[#FFFFFF] overflow-y-auto min-h-[240px]">
                      <LatvianInteractiveText
                        text={sourceText}
                        className="font-serif text-[22px] leading-[1.55] font-medium text-[#000000] whitespace-pre-wrap"
                      />
                      <p className="mt-4 pt-3 border-t border-[#D4D4CE] text-xs font-medium text-[#525252]">
                        Наведите мышкой на латышское слово — покажем все варианты перевода на русский. Нажмите «Правка», чтобы изменить текст.
                      </p>
                    </div>
                  ) : (
                    <textarea
                      value={sourceText}
                      onChange={(e) => {
                        if (e.target.value.length <= MAX_CHARS) {
                          setSourceText(e.target.value);
                        }
                      }}
                      placeholder={
                        direction === 'lv-ru'
                          ? 'Ievadiet tekstu latviešu valodā, ievelciet Word (.docx), PDF, ODT, RTF, TXT failu vai ierakstiet balsi…'
                          : 'Введите русский текст, перетащите сюда файл Word (.docx), PDF, ODT, RTF, TXT, фото или запишите речь голосом…'
                      }
                      className="flex-1 w-full p-5 font-serif text-[22px] leading-[1.55] font-medium text-[#000000] placeholder:text-[#595959] placeholder:font-sans placeholder:text-[15px] placeholder:font-normal bg-[#FFFFFF] resize-none focus:outline-none min-h-[240px]"
                    />
                  )}
                  {isImportingFile && (
                    <div className="absolute inset-0 bg-[#FFFFFF]/90 flex items-center justify-center gap-2.5 text-base font-semibold text-[#000000]">
                      <Loader2 className="w-5 h-5 animate-spin text-[#7A1424]" />
                      <span>Извлекаем текст…</span>
                    </div>
                  )}
                </div>

                {/* Source Input Toolbar */}
                <div className="px-4 py-3 border-t border-[#BFBFB8] bg-[#FFFFFF] rounded-b-xl flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <VoiceRecorderButton
                      lang={dirMeta.sourceLangCode}
                      onTranscript={(transcript) => {
                        setSourceText((prev) =>
                          prev.trim() ? `${prev.trim()} ${transcript}` : transcript
                        );
                        setImportMeta(`Голосовой ввод (${dirMeta.sourceShort})`);
                      }}
                      onError={(msg) => setErrorMsg(msg)}
                      disabled={isImportingFile || isTranslating}
                    />

                    <input
                      ref={docInputRef}
                      type="file"
                      accept=".docx,.pdf,.odt,.rtf,.txt,.md,.csv,.srt,.vtt,.html,.htm,.png,.jpg,.jpeg,.webp"
                      onChange={handleDocInputChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => docInputRef.current?.click()}
                      disabled={isImportingFile}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#000000] bg-[#FFFFFF] border border-[#8F8F88] hover:border-[#000000] hover:bg-[#EBEBE6]/60 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <FileUp className="w-4 h-4 text-[#262626]" />
                      <span>Word / PDF / файл</span>
                    </button>

                    <input
                      ref={audioInputRef}
                      type="file"
                      accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.flac"
                      onChange={handleAudioInputChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => audioInputRef.current?.click()}
                      disabled={isImportingFile}
                      title="Загрузить аудиозапись для расшифровки"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#000000] bg-[#FFFFFF] border border-[#8F8F88] hover:border-[#000000] hover:bg-[#EBEBE6]/60 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <AudioLines className="w-4 h-4 text-[#262626]" />
                      <span>Аудио</span>
                    </button>
                  </div>

                  {sourceText && (
                    <button
                      type="button"
                      onClick={() => {
                        setSourceText('');
                        setSourceInspectMode(false);
                        setImportMeta(null);
                      }}
                      className="px-3 py-1.5 text-sm font-semibold text-[#3A3A3A] hover:text-[#000000] transition-colors whitespace-nowrap"
                    >
                      Очистить
                    </button>
                  )}
                </div>
              </section>

              {/* RIGHT: Best Selected Translation */}
              <section className="flex flex-col bg-[#FFFFFF] border border-[#BFBFB8] rounded-xl min-h-[380px]">
                <div className="px-5 py-3.5 border-b border-[#BFBFB8] flex items-center justify-between gap-3">
                  <div className="text-sm flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                    <span className="font-bold text-[#000000] whitespace-nowrap">
                      {dirMeta.targetName} ({dirMeta.targetShort})
                    </span>
                    {activeEngineName && (
                      <>
                        <span aria-hidden="true" className="text-[#4A4A4A]">·</span>
                        <span className="font-semibold text-[#7A1424] truncate">
                          {activeEngineId === 'composite'
                            ? 'Уточнённый вариант'
                            : activeEngineName}
                        </span>
                      </>
                    )}
                    {winnerScoreObj && activeEngineId !== 'composite' && (
                      <>
                        <span aria-hidden="true" className="text-[#4A4A4A]">·</span>
                        <span className="font-mono font-bold text-[#000000] tabular-nums">
                          {winnerScoreObj.overallScore}/100
                        </span>
                      </>
                    )}
                  </div>

                  {activeTranslation && (
                    <span className="font-mono text-sm text-[#3A3A3A] tabular-nums whitespace-nowrap shrink-0">
                      {countWords(activeTranslation)} сл.
                    </span>
                  )}
                </div>

                <div className="flex-1 p-5 flex flex-col">
                  {isTranslating ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center py-8">
                      <Loader2 className="w-7 h-7 animate-spin text-[#7A1424]" />
                      <div className="space-y-1">
                        <p className="text-base font-semibold text-[#000000]">
                          Запрашиваем сервисы и сравниваем переводы…
                        </p>
                        <p className="text-sm text-[#3A3A3A]">
                          Выбираем максимально близкий к оригиналу вариант и строим подстрочник
                        </p>
                      </div>
                    </div>
                  ) : activeTranslation ? (
                    <>
                      {activeResponseDir === 'ru-lv' ? (
                        <div className="flex-1 flex flex-col">
                          <LatvianInteractiveText
                            text={activeTranslation}
                            className="font-serif text-[23px] leading-[1.55] font-medium text-[#000000] whitespace-pre-wrap"
                          />
                          <p className="mt-3 text-xs font-medium text-[#525252]">
                            Наведите мышкой на латышское слово — покажем все варианты перевода на русский
                          </p>
                        </div>
                      ) : (
                        <p className="font-serif text-[23px] leading-[1.55] font-medium text-[#000000] whitespace-pre-wrap flex-1">
                          {activeTranslation}
                        </p>
                      )}

                      {response?.analysis?.winnerBackTranslation && activeEngineId === response.analysis.winnerId && (
                        <div className="mt-5 pt-3 border-t border-[#D4D4CE] text-sm text-[#3A3A3A] leading-relaxed">
                          <span className="font-semibold text-[#000000]">
                            Обратный перевод ({activeResponseDirMeta.sourceShort}):{' '}
                          </span>
                          {activeResponseDir === 'lv-ru' ? (
                            <LatvianInteractiveText
                              text={response.analysis.winnerBackTranslation}
                              className="text-[#3A3A3A]"
                            />
                          ) : (
                            response.analysis.winnerBackTranslation
                          )}
                        </div>
                      )}

                      {response?.analysis?.recommendedComposite && (
                        <div className="mt-3 pt-3 border-t border-[#D4D4CE] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm">
                          <span className="text-[#3A3A3A]">
                            Доступен уточнённый объединённый вариант с правкой мелких неточностей.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (!response.analysis?.recommendedComposite) return;
                              setActiveEngineId('composite');
                              setActiveTranslation(response.analysis.recommendedComposite);
                              setActiveEngineName('Уточнённый вариант');
                            }}
                            className="font-bold text-[#7A1424] hover:underline whitespace-nowrap shrink-0 text-left"
                          >
                            Применить уточнённый
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4">
                      <p className="text-base font-bold text-[#000000]">
                        Здесь появится наиболее точный перевод
                      </p>
                      <p className="mt-2 text-sm text-[#3A3A3A] max-w-sm leading-relaxed">
                        Мы сравним ответы всех доступных сервисов по смыслу, грамматике и естественности и автоматически выберем лучший.
                      </p>
                    </div>
                  )}
                </div>

                {/* Output Toolbar */}
                <div className="px-4 py-3 border-t border-[#BFBFB8] bg-[#FFFFFF] rounded-b-xl flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!activeTranslation || isPlayingTts}
                      onClick={() => void handleSpeak(activeTranslation, activeResponseDirMeta.targetLangCode)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#000000] bg-[#FFFFFF] border border-[#8F8F88] hover:border-[#000000] disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {isPlayingTts ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#7A1424]" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-[#262626]" />
                      )}
                      <span>Озвучить</span>
                    </button>

                    <button
                      type="button"
                      disabled={!activeTranslation}
                      onClick={() => void handleCopy('best', activeTranslation)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#000000] bg-[#FFFFFF] border border-[#8F8F88] hover:border-[#000000] disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {copiedKey === 'best' ? (
                        <Check className="w-4 h-4 text-[#166534]" />
                      ) : (
                        <Copy className="w-4 h-4 text-[#262626]" />
                      )}
                      <span>{copiedKey === 'best' ? 'Скопировано' : 'Копировать'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!response || !activeTranslation}
                      onClick={() => {
                        if (!response) return;
                        downloadTextFile(
                          `skaidri-otchet-${activeResponseDir}.txt`,
                          buildComparisonReportText(response, activeTranslation, activeEngineName)
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#000000] bg-[#FFFFFF] border border-[#8F8F88] hover:border-[#000000] disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Download className="w-4 h-4 text-[#262626]" />
                      <span>Отчёт .txt</span>
                    </button>
                  </div>

                  <a
                    href="https://hugo.lv/en"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm font-semibold text-[#262626] hover:text-[#7A1424] transition-colors whitespace-nowrap"
                  >
                    <span>Hugo.lv</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </section>
            </div>

            {/* Sample Phrases Line */}
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 px-1 text-sm">
              <span className="text-[#3A3A3A] font-medium">Примеры ({dirMeta.shortLabel}):</span>
              {samplePhrases.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setSourceText(sample.text);
                    setStyle(sample.style);
                    setImportMeta(null);
                    setErrorMsg(null);
                  }}
                  className="font-semibold text-[#262626] hover:text-[#7A1424] underline underline-offset-4 decoration-[#8F8F88] hover:decoration-[#7A1424] transition-colors whitespace-nowrap"
                >
                  {sample.label}
                </button>
              ))}
            </div>

            {/* Control Bar */}
            <section className="bg-[#FFFFFF] border border-[#BFBFB8] rounded-xl p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[#000000] mr-1">Стиль:</span>
                  <div className="inline-flex flex-wrap items-center gap-0.5 p-1 bg-[#EBEBE6] border border-[#BFBFB8] rounded-lg">
                    {STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        title={opt.hint}
                        onClick={() => setStyle(opt.value)}
                        className={`px-3.5 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                          style === opt.value
                            ? 'bg-[#FFFFFF] text-[#000000] shadow-xs'
                            : 'text-[#3A3A3A] hover:text-[#000000]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleTranslate()}
                  disabled={isTranslating || !sourceText.trim()}
                  className="inline-flex items-center justify-center gap-2 px-7 py-3 text-base font-bold text-[#FFFFFF] bg-[#7A1424] hover:bg-[#5E0E1B] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A1424]"
                >
                  {isTranslating ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>Переводим…</span>
                    </>
                  ) : (
                    <span>Перевести и сравнить ({dirMeta.shortLabel})</span>
                  )}
                </button>
              </div>

              <div className="pt-3.5 border-t border-[#BFBFB8] flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-[#000000] mr-1">Сервисы:</span>
                {ENGINE_CONFIGS.map((engine) => {
                  const active = enabledEngines.includes(engine.id);
                  const status = providerStatus[engine.id];
                  const tooltip = status?.note || engine.description;
                  return (
                    <button
                      key={engine.id}
                      type="button"
                      onClick={() => toggleEngine(engine.id)}
                      title={tooltip}
                      aria-pressed={active}
                      className={`px-3.5 py-1.5 text-sm font-semibold rounded-md border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#F9EBEF] border-[#7A1424] text-[#7A1424]'
                          : 'bg-[#FFFFFF] border-[#8F8F88] text-[#262626] hover:border-[#000000]'
                      }`}
                    >
                      {engine.shortName}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Quick Summary Results Below Workbench */}
            {response && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
                <section className="flex flex-col bg-[#FFFFFF] border border-[#BFBFB8] rounded-xl p-6">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#BFBFB8]">
                    <h2 className="text-base font-bold text-[#000000]">
                      Рейтинг сервисов
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('compare')}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-[#7A1424] hover:underline whitespace-nowrap"
                    >
                      <span>Все варианты ({response.results.length})</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>

                  {response.analysis && response.analysis.scores.length > 0 ? (
                    <div className="mt-3 divide-y divide-[#D4D4CE] flex-1">
                      {response.analysis.scores.slice(0, 5).map((s) => {
                        const isWinner = s.id === response.analysis?.winnerId;
                        return (
                          <div
                            key={s.id}
                            className="py-3 flex items-center justify-between gap-3 text-[15px]"
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              <span className={isWinner ? 'font-bold text-[#000000]' : 'text-[#262626] font-medium'}>
                                {s.name}
                              </span>
                              {isWinner && (
                                <span className="text-sm font-bold text-[#7A1424] whitespace-nowrap">
                                  · лучший
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-sm font-bold text-[#000000] tabular-nums shrink-0">
                              {s.overallScore}/100
                            </span>
                          </div>
                        );
                      })}
                      {response.analysis.reasoning && (
                        <p className="pt-3.5 text-sm text-[#262626] leading-relaxed">
                          {response.analysis.reasoning}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="mt-3 text-sm text-[#3A3A3A] leading-relaxed flex-1">
                      {response.analysisError || `Получено переводов: ${okCount}. Откройте раздел «Сравнение» для просмотра и добавления Hugo.lv.`}
                    </div>
                  )}
                </section>

                <section className="flex flex-col bg-[#FFFFFF] border border-[#BFBFB8] rounded-xl p-6">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#BFBFB8]">
                    <h2 className="text-base font-bold text-[#000000]">
                      Подстрочный перевод
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('interlinear')}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-[#7A1424] hover:underline whitespace-nowrap"
                    >
                      <span>Открыть весь разбор</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>

                  {interlinearSentences.length > 0 ? (
                    <div className="mt-4 space-y-4 flex-1">
                      <div className="flex flex-wrap gap-x-5 gap-y-5">
                        {interlinearSentences[0].tokens.slice(0, 10).map((tok, i) => {
                          const lvSentence =
                            activeResponseDir === 'ru-lv'
                              ? interlinearSentences[0].targetSentence
                              : interlinearSentences[0].sourceSentence;
                          return (
                            <div
                              key={i}
                              className="flex flex-col min-w-[74px] pb-2 border-b border-[#BFBFB8]"
                            >
                              <span className="text-sm text-[#525252]">
                                {activeResponseDir === 'lv-ru' ? (
                                  <LatvianInteractiveText text={tok.source} context={lvSentence} />
                                ) : (
                                  tok.source
                                )}
                              </span>
                              <span className="mt-0.5 font-serif text-[16px] text-[#454545]">
                                {activeResponseDir === 'ru-lv' ? (
                                  <LatvianInteractiveText text={tok.literalTarget} context={lvSentence} />
                                ) : (
                                  tok.literalTarget
                                )}
                              </span>
                              <span className="font-serif text-[18px] font-semibold text-[#000000]">
                                {activeResponseDir === 'ru-lv' ? (
                                  <LatvianInteractiveText text={tok.bestTarget} context={lvSentence} />
                                ) : (
                                  tok.bestTarget
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      {interlinearSentences[0].literalSentence && (
                        <p className="text-sm text-[#3A3A3A] leading-relaxed">
                          <span className="font-semibold text-[#262626]">Дословно: </span>
                          <span className="font-serif italic text-[#454545]">
                            {activeResponseDir === 'ru-lv' ? (
                              <LatvianInteractiveText text={interlinearSentences[0].literalSentence} />
                            ) : (
                              interlinearSentences[0].literalSentence
                            )}
                          </span>
                        </p>
                      )}
                      {interlinearSentences[0].syntaxNote && (
                        <p className="text-sm text-[#262626] leading-relaxed">
                          <span className="font-bold text-[#000000]">Структура: </span>
                          {interlinearSentences[0].syntaxNote}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-3 text-sm text-[#3A3A3A] leading-relaxed flex-1">
                      Подстрочный разбор не сформирован для этого запроса.
                    </p>
                  )}
                </section>
              </div>
            )}
          </div>
        )}

        {activeTab === 'compare' && (
          <ComparisonPanel
            direction={activeResponseDir}
            sourceText={response?.sourceText || sourceText}
            results={response?.results ?? []}
            analysis={response?.analysis ?? null}
            analysisError={response?.analysisError}
            selectedEngineId={activeEngineId}
            onSelectMain={(id, translation, name) => {
              setActiveEngineId(id);
              setActiveTranslation(translation);
              setActiveEngineName(name);
            }}
            onAddManualAndReanalyze={handleAddManualAndReanalyze}
            onReanalyze={handleReanalyze}
            isReanalyzing={isReanalyzing}
          />
        )}

        {activeTab === 'interlinear' && (
          <InterlinearPanel
            direction={activeResponseDir}
            interlinear={interlinearSentences}
            winnerName={response?.analysis?.winnerName}
            onRefreshAnalysis={response ? handleReanalyze : undefined}
            isRefreshing={isReanalyzing}
          />
        )}

        {activeTab === 'history' && (
          <HistoryPanel
            items={history}
            onRestore={handleRestoreHistory}
            onDelete={(id) => setHistory((prev) => prev.filter((item) => item.id !== id))}
            onClearAll={() => setHistory([])}
          />
        )}
      </main>

      <footer className="border-t border-[#BFBFB8] bg-[#FFFFFF]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm text-[#3A3A3A]">
          <span className="font-medium text-[#000000]">Skaidri · Перевод и сравнение RU ⇄ LV</span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-medium">
            <a
              href="https://hugo.lv/en"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#000000] transition-colors"
            >
              Hugo.lv
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={`https://translate.yandex.ru/?source_lang=${dirMeta.sourceLangCode}&target_lang=${dirMeta.targetLangCode}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#000000] transition-colors"
            >
              Яндекс Переводчик
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={`https://translate.google.com/?sl=${dirMeta.sourceLangCode}&tl=${dirMeta.targetLangCode}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#000000] transition-colors"
            >
              Google Translate
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
