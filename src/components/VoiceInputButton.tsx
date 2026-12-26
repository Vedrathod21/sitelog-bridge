import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechConstructor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

interface VoiceInputButtonProps {
  onTranscript: (text: string) => void;
  label?: string;
}

export function VoiceInputButton({ onTranscript, label = 'Dictate' }: VoiceInputButtonProps) {
  const [supported] = useState<boolean>(() => Boolean(getSpeechConstructor()));
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // Ignore stop errors on unmount
      }
    };
  }, []);

  const toggle = () => {
    setError(null);
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechConstructor();
    if (!Ctor) {
      setError('Speech recognition is not supported in this browser.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const chunks: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const txt = event.results[i]?.[0]?.transcript?.trim();
          if (txt) chunks.push(txt);
        }
        if (chunks.length > 0) {
          onTranscript(chunks.join(' '));
        }
      };
      rec.onerror = (ev) => {
        setError(ev.error ? `Mic error: ${ev.error}` : 'Voice capture failed.');
        setListening(false);
      };
      rec.onend = () => setListening(false);
      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setError('Unable to access microphone.');
      setListening(false);
    }
  };

  if (!supported) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-md border border-[var(--cd-border)] px-2 py-1 text-[11px] text-[var(--cd-text-muted)] opacity-60"
        title="Voice dictation requires a browser supporting Web Speech API"
      >
        <MicOff className="h-3 w-3" />
        Voice N/A
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={toggle}
        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
          listening
            ? 'border-red-500/60 bg-red-500/15 text-red-400'
            : 'border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text-secondary)] hover:border-[var(--cd-accent)] hover:text-[var(--cd-text)]'
        }`}
        title={listening ? 'Stop dictation' : 'Capture field note via microphone'}
      >
        {listening ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
        {listening ? 'Stop' : label}
      </button>
      {error && <span className="text-[10px] text-red-400">{error}</span>}
    </span>
  );
}
