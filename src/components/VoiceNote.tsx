import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { startRecording, transcribe, type Recording } from '../voiceNote'

type Phase = 'idle' | 'recording' | 'working'

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/**
 * A voice note, text only: press to record, press again to stop, and what was said comes back as
 * lines for the caller to add. Nothing is kept of the recording. It uses the voice & chat API key;
 * without one, the press points at where to set it.
 */
export function VoiceNoteButton({
  onLines,
  className,
  label,
  title = 'Voice note: say it, and it is written down as items',
}: {
  /** What was said, one entry a line; never empty. */
  onLines: (lines: string[]) => void
  className: string
  /** A word beside the icon while idle (the page toolbar spells its buttons out). */
  label?: string
  title?: string
}) {
  const geminiKey = useStore((s) => s.data.settings.geminiKey)
  const notify = useStore((s) => s.notify)
  const requestPanel = useStore((s) => s.requestPanel)
  const [phase, setPhase] = useState<Phase>('idle')
  const [seconds, setSeconds] = useState(0)
  const recording = useRef<Recording | null>(null)
  const sending = useRef<AbortController | null>(null)
  // The latest finish, for the timer that stops a note at its limit.
  const finishRef = useRef<() => void>(() => {})

  const cancel = () => {
    recording.current?.cancel()
    recording.current = null
    sending.current?.abort()
    sending.current = null
    setPhase('idle')
  }

  const finish = async () => {
    const rec = recording.current
    if (!rec || !geminiKey) return
    recording.current = null
    const { wav, seconds: length } = rec.stop()
    // A slip of the finger, not a note.
    if (length < 0.4) {
      setPhase('idle')
      return
    }
    setPhase('working')
    const abort = new AbortController()
    sending.current = abort
    try {
      const lines = await transcribe(geminiKey, wav, abort.signal)
      if (abort.signal.aborted) return
      if (lines.length) onLines(lines)
      else notify('Nothing was heard in that voice note.')
    } catch (e) {
      if (abort.signal.aborted) return
      notify(`The voice note could not be written down: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      if (sending.current === abort) {
        sending.current = null
        setPhase('idle')
      }
    }
  }
  useEffect(() => {
    finishRef.current = () => void finish()
  })

  const start = async () => {
    if (!geminiKey) {
      notify('Voice notes use the voice & chat API key.', { label: 'Set up', run: () => requestPanel('voice') })
      return
    }
    try {
      const rec = await startRecording(() => finishRef.current())
      recording.current = rec
      setSeconds(0)
      setPhase('recording')
    } catch (e) {
      notify(`The microphone could not start: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // The clock while recording; Escape throws the note away.
  useEffect(() => {
    if (phase !== 'recording') return
    const timer = window.setInterval(() => setSeconds(recording.current?.seconds() ?? 0), 250)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && cancel()
    document.addEventListener('keydown', key)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('keydown', key)
    }
  }, [phase])

  // Leaving the page mid-note lets go of the microphone.
  useEffect(
    () => () => {
      recording.current?.cancel()
      sending.current?.abort()
    },
    [],
  )

  return (
    <button
      className={`${className} voice-note ${phase}`}
      title={phase === 'recording' ? 'Stop and write it down (Esc to discard)' : phase === 'working' ? 'Writing it down…' : title}
      aria-label={phase === 'recording' ? 'Stop the voice note' : phase === 'working' ? 'Writing the voice note down' : 'Record a voice note'}
      aria-pressed={phase === 'recording'}
      disabled={phase === 'working'}
      // Keeps the caret where it is on a page, so the note lands there.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => (phase === 'recording' ? void finish() : void start())}
    >
      {phase === 'recording' ? (
        <>
          <span className="voice-dot" aria-hidden="true" />
          <span className="voice-time" role="timer">
            {clock(seconds)}
          </span>
        </>
      ) : (
        <>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="5.75" y="1.75" width="4.5" height="8" rx="2.25" />
            <path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.25" />
          </svg>
          {phase === 'working' ? <span className="voice-time">…</span> : label}
        </>
      )}
    </button>
  )
}
