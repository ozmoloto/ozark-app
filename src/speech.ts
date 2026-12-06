interface SpeechResultLike {
  isFinal: boolean;
  0?: { transcript?: string };
}

interface SpeechEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

export function speechSupported(): boolean {
  return getCtor() !== null;
}

export interface SpeechSession {
  stop: () => void;
}

/**
 * Starts the browser Web Speech API. Returns null when the API is missing
 * or start() throws. Callers should keep a text field either way.
 */
export function startSpeech(options: {
  onTranscript: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): SpeechSession | null {
  const Ctor = getCtor();
  if (!Ctor) return null;
  const recognition = new Ctor();
  recognition.lang = "en-US";
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.onresult = (event) => {
    let text = "";
    for (let index = 0; index < event.results.length; index += 1) {
      text += event.results[index]?.[0]?.transcript ?? "";
    }
    const spoken = text.trim();
    if (spoken) options.onTranscript(spoken);
  };
  recognition.onerror = (event) => {
    if (event.error === "aborted" || event.error === "no-speech") return;
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      options.onError("Allow microphone access, or type your plan instead.");
      return;
    }
    options.onError("Voice input didn't start. Type your plan instead.");
  };
  recognition.onend = () => options.onEnd();
  try {
    recognition.start();
  } catch {
    options.onError("Voice input didn't start. Type your plan instead.");
    return null;
  }
  return {
    stop: () => {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.stop();
    },
  };
}
