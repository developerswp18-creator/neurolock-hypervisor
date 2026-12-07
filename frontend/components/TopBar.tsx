"use client";

import { useStore } from "@/lib/store";
import { sound } from "@/lib/soundEngine";
import { Led } from "./ui";

const act = (p: number) => (p < 0.3 ? "ACT I · MACRO" : p < 0.6 ? "ACT II · MONOLITH" : "ACT III · FORENSIC CHAMBER");

export function TopBar() {
  const p = useStore((s) => s.progress);
  const backend = useStore((s) => s.backend);
  const provider = useStore((s) => s.llmProvider);
  const audioOn = useStore((s) => s.audioOn);
  const setAudio = useStore((s) => s.setAudio);

  const toggleAudio = async () => {
    if (audioOn) {
      sound.disable();
      setAudio(false);
    } else {
      await sound.enable();
      setAudio(sound.enabled);
    }
  };

  const skip = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({ top: max * 0.86, behavior: "smooth" });
  };

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50">
      <div className="pointer-events-auto flex items-center justify-between px-[2vw] py-3 font-mono text-[10px] uppercase tracking-[0.22em] text-platinum/80">
        <div className="flex items-center gap-4">
          <span className="text-[13px] font-semibold tracking-[0.35em] text-platinum">NEUROLOCK</span>
          <span className="hidden text-platinum/40 md:inline">{act(p)}</span>
        </div>
        <div className="flex items-center gap-3 md:gap-5">
          <span className="hidden items-center gap-2 md:flex" title={`LLM: ${provider}`}>
            <Led on={backend === "online"} color={backend === "online" ? "#67E8F9" : "#EF4444"} pulse={backend === "connecting"} />
            {backend === "online" ? `API · ${provider}` : backend === "connecting" ? "connecting" : "API offline"}
          </span>
          {p < 0.8 && (
            <button onClick={skip} className="transition-colors hover:text-amber">
              [ skip → chamber ]
            </button>
          )}
          <button onClick={toggleAudio} className={`transition-colors hover:text-amber ${audioOn ? "text-amber" : ""}`} aria-pressed={audioOn}>
            [ audio: {audioOn ? "on" : "off"} ]
          </button>
        </div>
      </div>
      <div className="h-px w-full bg-platinum/10">
        <div className="h-full bg-gradient-to-r from-amber to-crimson" style={{ width: `${p * 100}%` }} />
      </div>
    </header>
  );
}
