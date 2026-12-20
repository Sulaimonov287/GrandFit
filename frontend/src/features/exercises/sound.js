/*
 * Workout sounds without audio files: short beeps for the last seconds, a ring when time is up
 * (Web Audio) and a Russian voice for the announcements (speechSynthesis, built into every browser).
 * Browsers only allow sound after a tap, so the player calls unlockSound() on its «Start» button.
 */

let ctx = null
let muted = false
let voice = null

export const setMuted = (m) => {
  muted = m
  if (m) window.speechSynthesis?.cancel()
}
export const isMuted = () => muted

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
  }
  if (ctx.state === 'suspended') ctx.resume()
  return ctx
}

function pickVoice() {
  const voices = window.speechSynthesis?.getVoices() || []
  return voices.find((v) => v.lang?.toLowerCase().startsWith('ru') && /google|milena|yandex|natural/i.test(v.name)) || voices.find((v) => v.lang?.toLowerCase().startsWith('ru')) || null
}

export function unlockSound() {
  audio()
  if (window.speechSynthesis) {
    voice = pickVoice()
    window.speechSynthesis.onvoiceschanged = () => (voice = pickVoice())
    // iOS speaks only after a first utterance inside a tap
    const u = new SpeechSynthesisUtterance('')
    window.speechSynthesis.speak(u)
  }
}

function tone(freq, start, duration, { type = 'sine', gain = 0.25 } = {}) {
  const a = audio()
  if (!a) return
  const t0 = a.currentTime + start
  const osc = a.createOscillator()
  const g = a.createGain()
  osc.type = type
  osc.frequency.value = freq
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
  osc.connect(g).connect(a.destination)
  osc.start(t0)
  osc.stop(t0 + duration + 0.05)
}

/** Short tick for 3-2-1. */
export function beep(high = false) {
  if (muted) return
  tone(high ? 1320 : 880, 0, 0.12, { type: 'square', gain: 0.08 })
}

/** The «ring» when the time of a set is over: a bell with a few overtones, three strokes. */
export function ring() {
  if (muted) return
  for (let i = 0; i < 3; i++) {
    const s = i * 0.32
    tone(1046, s, 0.9, { gain: 0.22 })
    tone(2093, s, 0.6, { gain: 0.08 })
    tone(3140, s, 0.35, { gain: 0.04 })
  }
}

/** Two rising notes: start of work. */
export function go() {
  if (muted) return
  tone(660, 0, 0.15, { type: 'triangle', gain: 0.2 })
  tone(990, 0.16, 0.25, { type: 'triangle', gain: 0.2 })
}

export function speak(text, { interrupt = true } = {}) {
  if (muted || !window.speechSynthesis || !text) return
  if (interrupt) window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'ru-RU'
  if (voice) u.voice = voice
  u.rate = 1
  window.speechSynthesis.speak(u)
}

export function stopSpeech() {
  window.speechSynthesis?.cancel()
}

// ---------------------------------------------------------------- keep the screen on during a workout
let lock = null
export async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !lock) {
      lock = await navigator.wakeLock.request('screen')
      lock.addEventListener('release', () => (lock = null))
    } else if (!on && lock) {
      await lock.release()
      lock = null
    }
  } catch {
    /* the screen may still dim: not critical */
  }
}
