// Browser speech helpers. Uses only the browser's own Web Speech API.
// No cloud voice, no account, no cost.

export function browserHasVoice(): boolean {
  if (typeof window === "undefined") return false
  const synth = (window as unknown as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
  const Utterance = (window as unknown as { SpeechSynthesisUtterance?: unknown })
    .SpeechSynthesisUtterance
  if (!synth || typeof Utterance !== "function") return false
  try {
    const voices = synth.getVoices()
    return Array.isArray(voices) && voices.length > 0
  } catch {
    return false
  }
}

// Plain text for the voice: drop markdown marks and code fences.
export function toSpeechText(text: string): string {
  return (text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/[*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}
