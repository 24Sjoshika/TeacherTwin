import { useState, useRef, useCallback } from 'react';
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

export function useVoice(language: SupportedLanguage) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const getSpeechRecognition = (): BrowserSpeechRecognitionConstructor | null => {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
  };

  const startListening = useCallback(
    (onFinalResult?: (text: string) => void) => {
      setVoiceError(null);
      const RecognitionCtor = getSpeechRecognition();
      if (!RecognitionCtor) {
        setVoiceError(
          'Browser speech API not active here. Use Wispr Flow dictation or type directly into the box.'
        );
        return;
      }

      try {
        const recognition = new RecognitionCtor();
        recognition.lang = LANG_CODES[language] || 'en-IN';
        recognition.interimResults = true;
        recognition.continuous = false;

        recognition.onstart = () => setIsListening(true);

        recognition.onresult = (event: BrowserSpeechResultEvent) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i++) {
            combined += event.results[i][0].transcript;
          }
          setTranscript(combined);
          const last = event.results[event.results.length - 1];
          if (last && last.isFinal && onFinalResult) {
            onFinalResult(combined.trim());
          }
        };

        recognition.onerror = (event: BrowserSpeechErrorEvent) => {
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

        recognition.onend = () => setIsListening(false);

        recognitionRef.current = recognition;
        recognition.start();
      } catch {
        setIsListening(false);
        setVoiceError('Unable to initialize browser mic. Use Wispr Flow or type directly.');
      }
    },
    [language]
  );

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setIsListening(false);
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