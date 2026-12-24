import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import type {
  EngineId,
  EngineResult,
  ManualTranslationInput,
  TranslationDirection,
  TranslationStyle,
} from './src/types/translator.ts';
import { getProviderAvailability, runAllTranslations } from './server/translators.ts';
import { analyzeTranslations } from './server/analyzer.ts';
import { extractDocumentText } from './server/documents.ts';
import { lookupLatvianWord } from './server/wordLookup.ts';
import { lookupWordInflection, type InflectionKind } from './server/wordInflection.ts';
import { audioAi, hasGeminiKey, extractGeminiErrorMessage } from './server/gemini.ts';

const PORT = Number(process.env.PORT) || 3000;
const MAX_TEXT_LENGTH = 12000;
const VALID_STYLES = new Set<TranslationStyle>(['neutral', 'formal', 'literary', 'conversational']);
const VALID_DIRECTIONS = new Set<TranslationDirection>(['ru-lv', 'lv-ru', 'ru-en', 'en-ru']);
const VALID_ENGINES = new Set<EngineId>([
  'google',
  'microsoft',
  'yandex',
  'hugo',
  'mymemory',
  'lingva',
  'libre',
  'deepl',
  'gemini',
  'manual',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB max
  },
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Health & provider configuration status (never exposes keys, only booleans and Russian descriptions)
app.get('/api/providers', (_req: Request, res: Response) => {
  res.json({
    providers: getProviderAvailability(),
    geminiConfigured: hasGeminiKey(),
  });
});

// Multi-engine translation + comparison + interlinear breakdown
app.post('/api/translate', async (req: Request, res: Response) => {
  try {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!rawText) {
      res.status(400).json({ error: 'Введите текст на русском языке для перевода.' });
      return;
    }
    if (rawText.length > MAX_TEXT_LENGTH) {
      res.status(400).json({
        error: `Максимальная длина текста за один перевод — ${MAX_TEXT_LENGTH} символов.`,
      });
      return;
    }

    const rawDirection = typeof req.body?.direction === 'string' ? req.body.direction : 'ru-lv';
    const direction: TranslationDirection = VALID_DIRECTIONS.has(rawDirection as TranslationDirection)
      ? (rawDirection as TranslationDirection)
      : 'ru-lv';

    const rawStyle = typeof req.body?.style === 'string' ? req.body.style : 'neutral';
    const style: TranslationStyle = VALID_STYLES.has(rawStyle as TranslationStyle)
      ? (rawStyle as TranslationStyle)
      : 'neutral';

    const requestedEngines: EngineId[] = Array.isArray(req.body?.engines)
      ? req.body.engines.filter((id: unknown): id is EngineId => typeof id === 'string' && VALID_ENGINES.has(id as EngineId))
      : ['gemini'];

    const manualTranslations: ManualTranslationInput[] = Array.isArray(req.body?.manualTranslations)
      ? req.body.manualTranslations
          .filter(
            (item: unknown): item is ManualTranslationInput =>
              Boolean(item) &&
              typeof (item as ManualTranslationInput).id === 'string' &&
              typeof (item as ManualTranslationInput).name === 'string' &&
              typeof (item as ManualTranslationInput).translation === 'string' &&
              (item as ManualTranslationInput).translation.trim().length > 0
          )
          .slice(0, 6)
      : [];

    const engineResults = await runAllTranslations(rawText, requestedEngines, direction, style);

    // Merge manual pasted translations (e.g. from Hugo.lv or Yandex web)
    const mergedResults: EngineResult[] = [...engineResults];
    for (const m of manualTranslations) {
      const safeId: EngineId = VALID_ENGINES.has(m.id) ? m.id : 'manual';
      const existingIdx = mergedResults.findIndex((r) => r.id === safeId);
      const entry: EngineResult = {
        id: safeId,
        name: m.name.trim().slice(0, 48),
        status: 'ok',
        translation: m.translation.trim().slice(0, MAX_TEXT_LENGTH),
        note: 'Добавлено вручную для сравнения',
        isManual: true,
      };
      if (existingIdx >= 0) {
        mergedResults[existingIdx] = entry;
      } else {
        mergedResults.push(entry);
      }
    }

    const { analysis, error: analysisError } = await analyzeTranslations(
      rawText,
      mergedResults,
      direction,
      style
    );

    res.json({
      sourceText: rawText,
      direction,
      style,
      results: mergedResults,
      analysis,
      analysisError,
      timestamp: Date.now(),
    });
  } catch (err) {
    console.error('Error in /api/translate:', err);
    res.status(500).json({ error: 'Не удалось выполнить перевод. Попробуйте ещё раз.' });
  }
});

// Re-run ONLY comparison and interlinear breakdown (e.g., after user pastes Hugo.lv or Yandex translation)
app.post('/api/analyze', async (req: Request, res: Response) => {
  try {
    const rawText = typeof req.body?.sourceText === 'string' ? req.body.sourceText.trim() : '';
    if (!rawText || rawText.length > MAX_TEXT_LENGTH) {
      res.status(400).json({ error: 'Некорректный исходный текст для сравнения.' });
      return;
    }

    const rawDirection = typeof req.body?.direction === 'string' ? req.body.direction : 'ru-lv';
    const direction: TranslationDirection = VALID_DIRECTIONS.has(rawDirection as TranslationDirection)
      ? (rawDirection as TranslationDirection)
      : 'ru-lv';

    const rawStyle = typeof req.body?.style === 'string' ? req.body.style : 'neutral';
    const style: TranslationStyle = VALID_STYLES.has(rawStyle as TranslationStyle)
      ? (rawStyle as TranslationStyle)
      : 'neutral';

    const results: EngineResult[] = Array.isArray(req.body?.results)
      ? req.body.results
          .filter(
            (r: unknown): r is EngineResult =>
              Boolean(r) &&
              typeof (r as EngineResult).id === 'string' &&
              typeof (r as EngineResult).name === 'string' &&
              typeof (r as EngineResult).translation === 'string'
          )
          .slice(0, 15)
      : [];

    const { analysis, error: analysisError } = await analyzeTranslations(
      rawText,
      results,
      direction,
      style
    );
    if (!analysis && analysisError) {
      res.status(502).json({ error: analysisError });
      return;
    }

    res.json({ analysis, analysisError });
  } catch (err) {
    console.error('Error in /api/analyze:', err);
    res.status(500).json({ error: 'Не удалось пересчитать сравнение переводов.' });
  }
});

// Document extraction: .docx, .pdf, .odt, .rtf, .txt, .md, .csv, .srt, .html, images (.png/.jpg/.webp)
app.post('/api/extract-document', upload.single('file'), async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Файл не передан.' });
      return;
    }
    const { text, method } = await extractDocumentText(
      file.buffer,
      file.originalname || 'document',
      file.mimetype || 'application/octet-stream'
    );
    const truncated = text.length > MAX_TEXT_LENGTH;
    res.json({
      text: truncated ? text.slice(0, MAX_TEXT_LENGTH) : text,
      originalLength: text.length,
      truncated,
      fileName: file.originalname,
      method,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Не удалось прочитать файл.';
    res.status(400).json({ error: message });
  }
});

// Audio transcription via Gemini 3.5 Transcribe (for voice recordings & audio files)
app.post('/api/transcribe', upload.single('audio'), async (req: Request, res: Response) => {
  try {
    if (!hasGeminiKey()) {
      res.status(503).json({
        error: 'Для распознавания аудио требуется ключ GEMINI_API_KEY в Settings > Secrets.',
      });
      return;
    }
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Аудиофайл не передан.' });
      return;
    }

    const allowedAudioMimes = new Set([
      'audio/webm',
      'audio/mp3',
      'audio/mpeg',
      'audio/wav',
      'audio/x-wav',
      'audio/ogg',
      'audio/mp4',
      'audio/m4a',
      'audio/x-m4a',
      'audio/aac',
      'audio/flac',
    ]);
    let mimeType = (file.mimetype || 'audio/webm').split(';')[0].trim().toLowerCase();
    if (!allowedAudioMimes.has(mimeType)) {
      const lower = (file.originalname || '').toLowerCase();
      if (lower.endsWith('.mp3')) mimeType = 'audio/mp3';
      else if (lower.endsWith('.wav')) mimeType = 'audio/wav';
      else if (lower.endsWith('.ogg')) mimeType = 'audio/ogg';
      else if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) mimeType = 'audio/mp4';
      else if (lower.endsWith('.flac')) mimeType = 'audio/flac';
      else mimeType = 'audio/webm';
    }
    if (mimeType === 'audio/mpeg') mimeType = 'audio/mp3';
    if (mimeType === 'audio/x-wav') mimeType = 'audio/wav';
    if (mimeType === 'audio/x-m4a') mimeType = 'audio/mp4';

    const speechLang = req.body?.lang === 'lv' ? 'lv' : req.body?.lang === 'en' ? 'en' : 'ru';
    const transcribePrompt =
      speechLang === 'lv'
        ? 'Расшифруй эту латышскую речь дословно со знаками препинания и правильной диакритикой (ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž). Верни только текст расшифровки без комментариев.'
        : speechLang === 'en'
          ? 'Transcribe this English speech verbatim with punctuation. Return only the transcript without comments.'
          : 'Расшифруй эту русскую речь дословно со знаками препинания. Верни только текст расшифровки без комментариев.';

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: file.buffer.toString('base64'),
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: transcribePrompt,
        },
      ],
      store: false,
    });

    const text = (interaction.output_text ?? '').trim();
    if (!text) {
      res.status(400).json({ error: 'Не удалось распознать речь в записи. Попробуйте говорить чётче.' });
      return;
    }

    res.json({ text });
  } catch (err) {
    res.status(502).json({ error: extractGeminiErrorMessage(err) });
  }
});

// Text-to-speech playback via Gemini 3.8 Flash Lite TTS (returns WAV audio)
app.post('/api/tts', async (req: Request, res: Response) => {
  try {
    if (!hasGeminiKey()) {
      res.status(503).json({ error: 'Для озвучки требуется ключ GEMINI_API_KEY.' });
      return;
    }
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1500) : '';
    const lang =
      req.body?.lang === 'ru' ? 'ru-RU' : req.body?.lang === 'en' ? 'en-US' : 'lv-LV';
    if (!text) {
      res.status(400).json({ error: 'Нет текста для озвучки.' });
      return;
    }

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              style: 'Clear, natural, calm pronunciation',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: lang,
            voice: 'Kore',
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Не удалось синтезировать речь.' });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    });
  } catch (err) {
    res.status(502).json({ error: extractGeminiErrorMessage(err) });
  }
});

// Fast cached Latvian / English word multi-meaning dictionary lookup for hover tooltips
app.post('/api/word-lookup', async (req: Request, res: Response) => {
  try {
    const word = typeof req.body?.word === 'string' ? req.body.word : '';
    const context = typeof req.body?.context === 'string' ? req.body.context : '';
    const lang: 'lv' | 'en' = req.body?.lang === 'en' ? 'en' : 'lv';
    if (!word.trim()) {
      res.status(400).json({ error: 'Слово не указано.' });
      return;
    }
    const result = await lookupLatvianWord(word, context, lang);
    res.json(result);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Не удалось получить варианты перевода.',
    });
  }
});

// On-demand full declension / conjugation tables for nouns, verbs, and adjectives
app.post('/api/word-inflection', async (req: Request, res: Response) => {
  try {
    const word = typeof req.body?.word === 'string' ? req.body.word : '';
    const context = typeof req.body?.context === 'string' ? req.body.context : '';
    const lang: 'lv' | 'en' = req.body?.lang === 'en' ? 'en' : 'lv';
    const rawKind = req.body?.kind;
    const kind: InflectionKind =
      rawKind === 'verb' || rawKind === 'adjective' ? rawKind : 'noun';
    if (!word.trim()) {
      res.status(400).json({ error: 'Слово не указано.' });
      return;
    }
    const result = await lookupWordInflection(word, kind, lang, context);
    res.json(result);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Не удалось построить таблицу склонения или спряжения.',
    });
  }
});

// Error handler for multer file size limits
app.use((err: Error, _req: Request, res: Response, _next: express.NextFunction) => {
  if (err && 'code' in err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: 'Файл слишком большой. Максимальный размер — 15 МБ.' });
    return;
  }
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера.' });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Skaidri server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
