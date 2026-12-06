import { useEffect, useRef, useState } from "react";
import { speechSupported, startSpeech, type SpeechSession } from "../speech";

interface PromptBoxProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
  examples: readonly string[];
}

export function PromptBox({ value, onChange, onSubmit, busy, examples }: PromptBoxProps) {
  const [canSpeak] = useState(() => speechSupported());
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const baseRef = useRef("");
  const sessionRef = useRef<SpeechSession | null>(null);

  useEffect(() => {
    return () => sessionRef.current?.stop();
  }, []);

  function stopListening() {
    sessionRef.current?.stop();
    sessionRef.current = null;
    setListening(false);
  }

  function toggleMic() {
    if (listening) {
      stopListening();
      return;
    }
    setSpeechError(null);
    baseRef.current = value.trim();
    const session = startSpeech({
      onTranscript: (spoken) => {
        onChange(baseRef.current ? `${baseRef.current} ${spoken}` : spoken);
      },
      onError: (message) => setSpeechError(message),
      onEnd: () => {
        sessionRef.current = null;
        setListening(false);
      },
    });
    if (!session) {
      setSpeechError("Voice input didn't start. Type your plan instead.");
      return;
    }
    sessionRef.current = session;
    setListening(true);
  }

  return (
    <form
      className="prompt"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        stopListening();
        onSubmit();
      }}
    >
      <div className="prompt-field">
        <textarea
          id="plan"
          name="plan"
          aria-labelledby="plan-title"
          rows={5}
          value={value}
          placeholder="Bachelorette weekend, a boat, dinner on the water…"
          onChange={(event) => onChange(event.target.value)}
        />
        {canSpeak ? (
          <button
            type="button"
            className="mic"
            aria-pressed={listening}
            aria-label={listening ? "Stop voice input" : "Start voice input"}
            onClick={toggleMic}
            disabled={busy}
          >
            <MicIcon />
          </button>
        ) : null}
      </div>
      {listening ? (
        <p className="hint" role="status">
          Listening… review the text, then build the plan.
        </p>
      ) : null}
      {speechError ? (
        <p className="hint" role="status">
          {speechError}
        </p>
      ) : null}
      {canSpeak ? null : (
        <p className="hint">Type your plan. Voice input appears when this browser supports the microphone.</p>
      )}
      <div className="prompt-actions">
        <button type="submit" className="btn" disabled={busy || value.trim() === ""}>
          {busy ? "Building…" : "Build my plan"}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => onChange("")}
          disabled={value.length === 0 || busy}
        >
          Clear
        </button>
      </div>
      <div className="examples">
        <p className="examples-label">Try an example</p>
        {examples.map((example) => (
          <button
            key={example}
            type="button"
            className="chip"
            onClick={() => onChange(example)}
            disabled={busy}
          >
            {example}
          </button>
        ))}
      </div>
    </form>
  );
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20">
      <path
        fill="currentColor"
        d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V20H9v2h6v-2h-2v-2.08A7 7 0 0 0 19 11h-2z"
      />
    </svg>
  );
}
