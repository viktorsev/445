import mammoth from 'mammoth';
import JSZip from 'jszip';
import iconv from 'iconv-lite';
import { ai, hasGeminiKey, extractGeminiErrorMessage } from './gemini.ts';

function stripXmlTags(xml: string): string {
  return xml
    .replace(/<text:line-break\s*\/>/g, '\n')
    .replace(/<text:tab\s*\/>/g, '\t')
    .replace(/<\/text:p>/g, '\n\n')
    .replace(/<\/text:h>/g, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripRtf(input: string): string {
  // Handle basic Unicode escapes (\uN?) and hex escapes (\'xx in cp1251)
  const decodedHex = input.replace(/\\'([0-9a-fA-F]{2})/g, (_, hex: string) => {
    const buf = Buffer.from([parseInt(hex, 16)]);
    return iconv.decode(buf, 'win1251');
  });
  return decodedHex
    .replace(/\\u(-?\d+)\??/g, (_, numStr: string) => {
      let code = parseInt(numStr, 10);
      if (code < 0) code += 65536;
      return String.fromCharCode(code);
    })
    .replace(/\\par\b\s?/g, '\n')
    .replace(/\\line\b\s?/g, '\n')
    .replace(/\\tab\b\s?/g, '\t')
    .replace(/\{\\\*?[^{}]*\}/g, '')
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodeTextBuffer(buffer: Buffer): string {
  const utf8 = buffer.toString('utf8').replace(/^\uFEFF/, '');
  // Heuristic: if replacement characters appear heavily, try Windows-1251 (common for Russian .txt)
  const replacementCount = (utf8.match(/\uFFFD/g) || []).length;
  if (replacementCount > 0 && replacementCount >= Math.max(2, utf8.length * 0.01)) {
    return iconv.decode(buffer, 'win1251').trim();
  }
  return utf8.trim();
}

async function extractWithGeminiMultimodal(
  buffer: Buffer,
  mimeType: string,
  kind: 'document' | 'image'
): Promise<string> {
  if (!hasGeminiKey()) {
    throw new Error('Для распознавания PDF и изображений требуется ключ GEMINI_API_KEY.');
  }
  try {
    const base64 = buffer.toString('base64');
    const contentBlock =
      kind === 'document'
        ? { type: 'document' as const, mime_type: mimeType, data: base64 }
        : { type: 'image' as const, mime_type: mimeType, data: base64 };

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction:
        'Извлеки весь читаемый текст из документа или изображения, сохраняя абзацы, списки и пунктуацию. Не переводи текст и не добавляй никаких комментариев, заголовков или пояснений — верни только извлечённый текст.',
      input: [
        contentBlock,
        {
          type: 'text',
          text: 'Извлеки весь текст из этого файла дословно.',
        },
      ],
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });
    const text = (interaction.output_text ?? '').trim();
    if (!text) {
      throw new Error('В файле не удалось обнаружить текст.');
    }
    return text;
  } catch (err) {
    throw new Error(extractGeminiErrorMessage(err));
  }
}

export async function extractDocumentText(
  buffer: Buffer,
  originalName: string,
  mimeType: string
): Promise<{ text: string; method: string }> {
  const lowerName = originalName.toLowerCase();
  const ext = lowerName.includes('.') ? lowerName.slice(lowerName.lastIndexOf('.')) : '';

  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    const text = result.value.replace(/\n{3,}/g, '\n\n').trim();
    if (!text) throw new Error('Файл Word (.docx) не содержит читаемого текста.');
    return { text, method: 'Разбор Word (.docx)' };
  }

  if (ext === '.odt') {
    const zip = await JSZip.loadAsync(buffer);
    const contentXml = await zip.file('content.xml')?.async('string');
    if (!contentXml) throw new Error('Не удалось найти содержимое в документе .odt.');
    const text = stripXmlTags(contentXml);
    if (!text) throw new Error('Документ .odt не содержит текста.');
    return { text, method: 'Разбор OpenDocument (.odt)' };
  }

  if (ext === '.rtf') {
    const raw = buffer.toString('latin1');
    const text = stripRtf(raw);
    if (!text) throw new Error('Не удалось извлечь текст из файла .rtf.');
    return { text, method: 'Разбор RTF' };
  }

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    const text = await extractWithGeminiMultimodal(buffer, 'application/pdf', 'document');
    return { text, method: 'Распознавание PDF (Gemini)' };
  }

  if (
    ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ||
    ['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)
  ) {
    const safeMime =
      mimeType && ['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)
        ? mimeType
        : ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : 'image/jpeg';
    const text = await extractWithGeminiMultimodal(buffer, safeMime, 'image');
    return { text, method: 'Распознавание текста с изображения (OCR)' };
  }

  if (['.txt', '.md', '.csv', '.srt', '.vtt', '.log', '.json', '.xml', '.html', '.htm'].includes(ext) || mimeType.startsWith('text/')) {
    let text = decodeTextBuffer(buffer);
    if (ext === '.html' || ext === '.htm') {
      text = text
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
    if (!text) throw new Error('Текстовый файл пуст.');
    return { text, method: 'Чтение текстового файла' };
  }

  throw new Error(
    `Формат «${ext || mimeType || 'неизвестный'}» не поддерживается. Загрузите .docx, .pdf, .odt, .rtf, .txt, .md, .csv, .srt, .html или изображение (.png/.jpg/.webp).`
  );
}
