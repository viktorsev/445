import { useEffect, useRef, useState, type FC } from 'react';
import { Mic, Square, Loader2 } from 'lucide-react';

interface VoiceRecorderButtonProps {
  lang: 'ru' | 'lv' | 'en';
  onTranscript: (text: string) => void;
  onError: (msg: string) => void;
  disabled?: boolean;
}

export const VoiceRecorderButton: FC<VoiceRecorderButtonProps> = ({
  lang,
  onTranscript,
  onError,
  disabled,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopTracks = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const transcribeAudioBlob = async (blob: Blob, filename: string) => {
    setIsTranscribing(true);
    try {
      const formData = new FormData();
      formData.append('audio', blob, filename);
      formData.append('lang', lang);
      const res = await fetch('/api/transcribe', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        throw new Error(data.error || 'Не удалось расшифровать запись.');
      }
      onTranscript(data.text);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Ошибка распознавания голоса.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleStart = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError('Запись с микрофона недоступна в этом браузере. Загрузите аудиофайл (.mp3, .wav, .m4a).');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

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

      chunksRef.current = [];
      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const type = recorder.mimeType || 'audio/webm';
        const ext = type.includes('mp4') ? 'm4a' : 'webm';
        const blob = new Blob(chunksRef.current, { type });
        stopTracks();
        if (blob.size < 200) {
          onError('Запись слишком короткая.');
          return;
        }
        void transcribeAudioBlob(blob, `voice-note.${ext}`);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setSeconds(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      stopTracks();
      setIsRecording(false);
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        onError('Доступ к микрофону запрещён. Разрешите его в настройках браузера или загрузите аудиофайл.');
      } else {
        onError('Не удалось включить микрофон. Проверьте подключение устройства.');
      }
    }
  };

  const handleStop = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const formattedTime = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  if (isTranscribing) {
    return (
      <button
        type="button"
        disabled
        className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-[#F5FAF7] bg-[#184534] border border-[#488970] rounded-lg whitespace-nowrap shrink-0"
      >
        <Loader2 className="w-4 h-4 animate-spin text-[#6EE7B7]" />
        <span>Расшифровка…</span>
      </button>
    );
  }

  if (isRecording) {
    return (
      <button
        type="button"
        onClick={handleStop}
        className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-[#FFFFFF] bg-[#991B1B] hover:bg-[#B91C1C] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F87171]"
      >
        <Square className="w-3.5 h-3.5 fill-current" />
        <span className="font-mono tabular-nums">Стоп · {formattedTime}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleStart()}
      disabled={disabled}
      title={
        lang === 'lv'
          ? 'Записать голос на латышском языке'
          : lang === 'en'
            ? 'Записать голос на английском языке'
            : 'Записать голос на русском языке'
      }
      className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-[#F5FAF7] bg-[#113025] border border-[#488970] hover:border-[#6EE7B7] hover:bg-[#184534] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6EE7B7]"
    >
      <Mic className="w-4 h-4 text-[#6EE7B7]" />
      <span>Голос</span>
    </button>
  );
};
