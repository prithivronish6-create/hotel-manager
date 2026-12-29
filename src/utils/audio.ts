// Procedural Web Audio API feedback + accessible Tamil/English SpeechSynthesis helper

let audioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function playKitchenBell(): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  [880, 1320].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.12);
    gain.gain.setValueAtTime(0.001, now + i * 0.12);
    gain.gain.exponentialRampToValueAtTime(0.16, now + i * 0.12 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.12);
    osc.stop(now + i * 0.12 + 0.58);
  });
}

export function playOrderConfirmChime(): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  [523.25, 659.25, 783.99].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + i * 0.08);
    gain.gain.setValueAtTime(0.001, now + i * 0.08);
    gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.08 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.08);
    osc.stop(now + i * 0.08 + 0.38);
  });
}

export function speakDish(textTa: string, textEn: string, mode: 'both' | 'ta' | 'en' = 'both'): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const speakText = mode === 'en' ? textEn : mode === 'ta' ? textTa : `${textTa}. ${textEn}`;
    const utter = new SpeechSynthesisUtterance(speakText);
    utter.lang = mode === 'en' ? 'en-IN' : 'ta-IN';
    utter.rate = 0.92;
    const voices = window.speechSynthesis.getVoices();
    const taVoice = voices.find((v) => v.lang.toLowerCase().startsWith('ta'));
    const enInVoice = voices.find((v) => v.lang.toLowerCase().startsWith('en-in'));
    if (mode === 'ta' && taVoice) utter.voice = taVoice;
    else if (mode === 'en' && enInVoice) utter.voice = enInVoice;
    else if (mode === 'both' && taVoice) utter.voice = taVoice;
    else if (enInVoice) {
      utter.lang = 'en-IN';
      utter.text = textEn;
      utter.voice = enInVoice;
    } else if (mode !== 'en') {
      utter.lang = 'en-US';
      utter.text = textEn;
    }
    window.speechSynthesis.speak(utter);
  } catch {
    // Graceful no-op on restricted browsers
  }
}
