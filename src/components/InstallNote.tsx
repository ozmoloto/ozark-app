import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
}

export function InstallNote() {
  const [standalone, setStandalone] = useState(false);
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    setStandalone(isStandalone());
    const media = window.matchMedia("(display-mode: standalone)");
    const onChange = () => setStandalone(isStandalone());
    media.addEventListener("change", onChange);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);

    return () => {
      media.removeEventListener("change", onChange);
      window.removeEventListener("beforeinstallprompt", onPrompt);
    };
  }, []);

  async function install() {
    if (!promptEvent) return;
    await promptEvent.prompt();
    await promptEvent.userChoice;
    setPromptEvent(null);
  }

  if (standalone) {
    return <p>You are using the installed app.</p>;
  }

  return (
    <div className="install">
      <p>Install this planner on your phone or computer. The catalog works offline after the first load.</p>
      {promptEvent ? (
        <button type="button" className="btn btn-secondary" onClick={() => void install()}>
          Install app
        </button>
      ) : null}
      <ul>
        <li>Desktop Chrome or Edge: use the install icon in the address bar.</li>
        <li>Android Chrome: open the browser menu and choose Install app.</li>
        <li>iPhone or iPad: in Safari, tap Share, then Add to Home Screen.</li>
      </ul>
    </div>
  );
}
