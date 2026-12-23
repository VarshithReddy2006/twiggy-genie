import React, { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import { api } from '../api'

interface Props {
  disabled?: boolean
  language: 'auto' | 'en' | 'hinglish'
  onTranscript: (text: string, source: string) => void
  onError: (msg: string) => void
}

export default function VoiceButton({ disabled, language, onTranscript, onError }: Props) {
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState(false)
  const [secs, setSecs] = useState(0)
  const mediaRecRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
      mediaRecRef.current?.stream.getTracks().forEach((t) => t.stop())
    }
  }, [])

  function formatTime(s: number) {
    return `0:${String(s).padStart(2, '0')}`
  }

  function startBrowserFallback() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) {
      onError('Microphone speech recognition is not supported in this browser.')
      return
    }
    const rec = new SR()
    rec.lang = language === 'hinglish' ? 'en-IN' : 'en-IN'
    rec.interimResults = false
    setRecording(true)
    setSecs(0)
    timerRef.current = window.setInterval(() => setSecs((s) => s + 1), 1000)
    rec.onresult = (ev: any) => {
      const text = ev.results?.[0]?.[0]?.transcript || ''
      if (text.trim()) onTranscript(text.trim(), 'Browser Speech')
    }
    rec.onerror = () => onError('Could not capture speech. Try typing or check mic permission.')
    rec.onend = () => {
      setRecording(false)
      if (timerRef.current) window.clearInterval(timerRef.current)
    }
    rec.start()
  }

  async function startRecording() {
    if (disabled || busy) return
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      startBrowserFallback()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      chunksRef.current = []
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        if (timerRef.current) window.clearInterval(timerRef.current)
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        if (blob.size < 200) {
          setRecording(false)
          return
        }
        setBusy(true)
        try {
          const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('wav') ? 'wav' : 'webm'
          const out = await api.transcribeVoice(blob, `voice.${ext}`)
          if (out.text.trim()) {
            onTranscript(out.text.trim(), 'Voice · Whisper')
          } else {
            onError('Heard silence—please try speaking a little closer to the mic.')
          }
        } catch (err: any) {
          if (err.status === 503 || err.status === 502) {
            onError('Switching to browser speech fallback...')
            startBrowserFallback()
          } else {
            onError(err.message || 'Voice transcription failed.')
          }
        } finally {
          setBusy(false)
          setRecording(false)
          setSecs(0)
        }
      }
      mediaRecRef.current = recorder
      recorder.start()
      setRecording(true)
      setSecs(0)
      timerRef.current = window.setInterval(() => setSecs((s) => s + 1), 1000)
    } catch {
      startBrowserFallback()
    }
  }

  function stopRecording() {
    mediaRecRef.current?.stop()
  }

  return (
    <div className="relative flex items-center">
      {recording && (
        <div className="absolute -top-10 right-0 whitespace-nowrap bg-white border border-orange-200 shadow-md rounded-full px-3 py-1 text-[11px] font-semibold text-slate-800">
          {formatTime(secs)} · Listening ({language === 'en' ? 'EN' : 'EN/Hinglish'})
        </div>
      )}
      <button
        type="button"
        disabled={disabled || busy}
        onClick={recording ? stopRecording : startRecording}
        title={recording ? 'Stop recording & transcribe' : 'Speak order (English or Hinglish)'}
        className={`relative p-3 rounded-full transition shadow-sm ${
          recording
            ? 'bg-orange-600 text-white ring-4 ring-orange-200 animate-pulse'
            : busy
              ? 'bg-orange-200 text-orange-800'
              : 'bg-orange-50 hover:bg-orange-100 text-orange-600 border border-orange-200'
        }`}
      >
        {recording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
      </button>
    </div>
  )
}
