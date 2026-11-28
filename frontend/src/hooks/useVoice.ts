import { useState, useRef, useCallback, useEffect } from 'react';
import type { SupportedLanguage } from '../types.ts';

interface BrowserSpeechAlternative {
  transcript: string;
}

interface BrowserSpeechResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechAlternative;
}

interface BrowserSpeechResultEvent {
  results: {
    length: number;
    [index: number]: BrowserSpeechResult;
  };
}

interface BrowserSpeechErrorEvent {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((event: BrowserSpeechResultEvent) => void) | null;
  onerror: ((event: BrowserSpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

declare global {
  interface Window {
    SpeechRecognition?: BrowserSpeechRecognitionConstructor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
  }
}

const LANG_CODES: Record<SupportedLanguage, string> = {
  English: 'en-IN',
  Kannada: 'kn-IN',
  Hindi: 'hi-IN',
  Tamil: 'ta-IN',
  Telugu: 'te-IN',
  Malayalam: 'ml-IN',
};

export function useVoice(language: SupportedLanguage, continuous = false) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const keepListening = useRef(false);
  const restartTimer = useRef<number | undefined>(undefined);

  const getSpeechRecognition = (): BrowserSpeechRecognitionConstructor | null => {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
  };

  const startListening = useCallback(
    (onFinalResult?: (text: string) => void) => {
      if (recognitionRef.current || restartTimer.current !== undefined) return;
      setVoiceError(null);
      const RecognitionCtor = getSpeechRecognition();
      if (!RecognitionCtor) {
        setVoiceError(
          'Browser speech API not active here. Use Wispr Flow dictation or type directly into the box.'
        );
        return;
      }

      setTranscript('');
      setIsListening(true);
      keepListening.current = continuous;
      let previousSegments = '';

      const startSegment = () => {
        let finalSegment = '';
        try {
          const recognition = new RecognitionCtor();
          recognition.lang = LANG_CODES[language] || 'en-IN';
          recognition.interimResults = true;
          recognition.continuous = continuous;

          recognition.onresult = (event: BrowserSpeechResultEvent) => {
            const pieces: string[] = [];
            const finalized: string[] = [];
            for (let i = 0; i < event.results.length; i++) {
              const result = event.results[i];
              const text = result[0].transcript.trim();
              pieces.push(text);
              if (result.isFinal) finalized.push(text);
            }
            finalSegment = finalized.join(' ').trim();
            setTranscript([previousSegments, pieces.join(' ')].filter(Boolean).join(' '));
            const last = event.results[event.results.length - 1];
            if ((continuous || last?.isFinal) && finalSegment) {
              onFinalResult?.([previousSegments, finalSegment].filter(Boolean).join(' '));
            }
          };

          recognition.onerror = (event: BrowserSpeechErrorEvent) => {
            if (continuous && event.error === 'no-speech') return;
            keepListening.current = false;
            setIsListening(false);
            if (event.error === 'not-allowed') {
              setVoiceError(
                'Microphone access blocked by browser. You can still use Wispr Flow or type your question.'
              );
            } else {
              setVoiceError(
                `Speech recognition notice (${event.error}). You can dictate via Wispr Flow or type below.`
              );
            }
          };

          recognition.onend = () => {
            if (recognitionRef.current !== recognition) return;
            recognitionRef.current = null;
            if (!keepListening.current) {
              setIsListening(false);
              return;
            }
            previousSegments = [previousSegments, finalSegment].filter(Boolean).join(' ');
            restartTimer.current = window.setTimeout(() => {
              restartTimer.current = undefined;
              if (keepListening.current) startSegment();
            }, 250);
          };

          recognitionRef.current = recognition;
          recognition.start();
        } catch {
          recognitionRef.current = null;
          keepListening.current = false;
          setIsListening(false);
          setVoiceError('Unable to initialize browser mic. Use Wispr Flow or type directly.');
        }
      };
      startSegment();
    },
    [continuous, language]
  );

  const stopListening = useCallback(() => {
    keepListening.current = false;
    window.clearTimeout(restartTimer.current);
    restartTimer.current = undefined;
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    } else {
      setIsListening(false);
    }
  }, []);

  useEffect(() => () => {
    keepListening.current = false;
    window.clearTimeout(restartTimer.current);
    restartTimer.current = undefined;
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = recognition.onerror = recognition.onend = null;
      recognition.stop();
    }
  }, []);

  const speak = useCallback(
    (text: string, overrideLang?: SupportedLanguage) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      if (typeof SpeechSynthesisUtterance === 'undefined') return;
      const utterance = new SpeechSynthesisUtterance(text);
      const targetLang = overrideLang || language;
      utterance.lang = LANG_CODES[targetLang] || 'en-IN';
      utterance.rate = 0.96;

      const voices = window.speechSynthesis.getVoices();
      const matched = voices.find((v) =>
        v.lang.toLowerCase().startsWith(utterance.lang.slice(0, 2).toLowerCase())
      );
      if (matched) utterance.voice = matched;

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [language]
  );

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  return {
    isListening,
    isSpeaking,
    transcript,
    setTranscript,
    voiceError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
