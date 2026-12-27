/** Classification and wording for automatic background removal failures. */
export type AiFailure = 'download' | 'unsupported' | 'memory' | 'worker' | 'processing'

/** What the worker was doing: fetching files, starting the runtime, or processing the image. */
export type AiPhase = 'download' | 'start' | 'run'

export const AI_COPY: Record<AiFailure, string> = {
  download:
    "Couldn't download the AI model. Check your internet connection and try again, or switch to Manual mode.",
  unsupported:
    "Automatic background removal isn't supported in this browser. Try a different browser or use Manual mode.",
  memory: "Your device couldn't process this image. Try a smaller image or switch to Manual mode.",
  worker: 'Automatic background removal is temporarily unavailable. Try again or use Manual mode.',
  processing: "Automatic background removal couldn't be completed. Try again or switch to Manual mode.",
}

export function classifyAiFailure(phase: AiPhase, error: unknown): AiFailure {
  const text = error instanceof Error ? error.name + ' ' + error.message : String(error)
  if (error instanceof RangeError || /out of memory|memory access|allocat/i.test(text)) return 'memory'
  if (phase === 'download') return 'download'
  if (phase === 'run') return 'processing'
  if (/failed to fetch|networkerror|load failed|dynamically imported module|importing a module/i.test(text)) return 'download'
  if (/CompileError|LinkError|simd/i.test(text)) return 'unsupported'
  return 'worker'
}
