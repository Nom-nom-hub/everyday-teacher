"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { PageShell } from "@/components/ui/page-shell"
import {
  DEFAULT_AI_CONFIG,
  DEFAULT_LEARNER_PROFILE,
  loadAIConfig,
  saveAIConfig,
  clearAIConfig,
  loadLearnerProfile,
  saveLearnerProfile,
  type AIConfig,
  type LearnerProfile,
  type LearnerLevel,
  type LearnerStyle,
} from "@/lib/ai/client-config"
import {
  AI_MODELS,
  MODEL_REFUSED_MESSAGE,
  isKnownModel,
  isModelRefusal,
} from "@/lib/ai/models"
import { browserHasVoice } from "@/lib/speech"

function friendlyTestError(raw: string, fallback: string, code?: string): string {
  const message = raw || fallback
  if (code === "MODEL_REFUSED" || message === MODEL_REFUSED_MESSAGE || isModelRefusal(message)) {
    return MODEL_REFUSED_MESSAGE
  }
  if (/api key|unauthori[sz]ed|401|403/i.test(message)) {
    return "Your FreeAI key was rejected. Check the key and try again."
  }
  if (/failed to fetch|network|load failed|econn|timeout/i.test(message)) {
    return "Could not reach your local server. Check the server is running and try again."
  }
  if (/model/i.test(message)) {
    return `The teacher could not use this model. Check the model name. (${message})`
  }
  return message
}

export default function SettingsPage() {
  const [config, setConfig] = useState<AIConfig>(DEFAULT_AI_CONFIG)
  const [profile, setProfile] = useState<LearnerProfile>(DEFAULT_LEARNER_PROFILE)
  const [saved, setSaved] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [voiceOk, setVoiceOk] = useState(false)

  useEffect(() => {
    setConfig(loadAIConfig())
    setProfile(loadLearnerProfile())
    setLoaded(true)
    const updateVoice = () => setVoiceOk(browserHasVoice())
    updateVoice()
    window.addEventListener("voiceschanged", updateVoice)
    const synth = (window as unknown as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
    synth?.addEventListener?.("voiceschanged", updateVoice)
    return () => {
      window.removeEventListener("voiceschanged", updateVoice)
      synth?.removeEventListener?.("voiceschanged", updateVoice)
    }
  }, [])

  const update = (field: keyof AIConfig, value: string) => {
    setConfig((prev) => ({ ...prev, [field]: value }))
    setSaved(false)
    setTestResult(null)
  }

  const updateProfile = <K extends keyof LearnerProfile>(field: K, value: LearnerProfile[K]) => {
    setProfile((prev) => ({ ...prev, [field]: value }))
    setSaved(false)
    setTestResult(null)
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    saveAIConfig({
      apiKey: config.apiKey.trim(),
      baseUrl: config.baseUrl.trim() || DEFAULT_AI_CONFIG.baseUrl,
      model: config.model.trim() || DEFAULT_AI_CONFIG.model,
    })
    saveLearnerProfile({
      level: profile.level,
      style: profile.style,
      goal: profile.goal.trim().slice(0, 200),
      readAloud: profile.readAloud,
    })
    setSaved(true)
    setTestResult(null)
  }

  const toggleReadAloud = (checked: boolean) => {
    const next = { ...profile, readAloud: checked }
    setProfile(next)
    saveLearnerProfile({
      level: next.level,
      style: next.style,
      goal: next.goal.trim().slice(0, 200),
      readAloud: next.readAloud,
    })
    setSaved(true)
    setTestResult(null)
  }

  const handleClear = () => {
    clearAIConfig()
    setConfig({ ...DEFAULT_AI_CONFIG })
    setSaved(false)
    setTestResult(null)
  }

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: "Say hello in one short sentence." }],
          teachingMode: "standard",
          aiConfig: {
            apiKey: config.apiKey.trim(),
            baseUrl: config.baseUrl.trim() || undefined,
            model: config.model.trim() || undefined,
          },
        }),
      })
      let data: any = null
      try {
        data = await res.json()
      } catch {
        data = null
      }
      if (res.ok) {
        setTestResult({ ok: true, message: "Connection works. The teacher replied." })
      } else {
        setTestResult({
          ok: false,
          message: friendlyTestError(data?.error || "", "Connection failed.", data?.code),
        })
      }
    } catch (error: any) {
      setTestResult({
        ok: false,
        message: friendlyTestError(error?.message || "", "Connection failed."),
      })
    } finally {
      setTesting(false)
    }
  }

  return (
    <PageShell
      eyebrow="Setup"
      title="Settings"
      description="Everyday Teacher runs on your own FreeAI API key. Bring your key and the teacher is ready."
      actions={
        <Link href="/" className="btn-secondary">
          Back to Learn
        </Link>
      }
    >
      <div className="grid gap-5 md:grid-cols-[290px_minmax(0,1fr)]">
        <div className="space-y-5">
          <section className="panel p-5">
            <h2 className="t-section">Privacy</h2>
            <p className="t-small mt-2 text-stone">
              The key and your learner profile are saved only in this browser.
              They are sent to your local server with each question and are
              never stored on disk or logged.
            </p>
          </section>

          <section className="panel p-5">
            <h2 className="eyebrow">Get started</h2>
            <ol className="mt-3 space-y-3 text-[14px] text-stone">
              <li className="flex gap-3">
                <span className="tabular text-cream">01</span>
                <span>Copy your key from freeai.com.</span>
              </li>
              <li className="flex gap-3">
                <span className="tabular text-cream">02</span>
                <span>Paste it here and save.</span>
              </li>
              <li className="flex gap-3">
                <span className="tabular text-cream">03</span>
                <span>Run the connection test.</span>
              </li>
            </ol>
          </section>
        </div>

        <form onSubmit={handleSave} className="panel p-5 sm:p-8" aria-busy={!loaded}>
          {!loaded && (
            <p role="status" className="mb-5 text-[14px] text-stone">
              Loading saved settings…
            </p>
          )}

          <section aria-labelledby="connection-heading">
            <h2 id="connection-heading" className="t-section">
              FreeAI connection
            </h2>

            <div className="mt-5 space-y-5">
              <div>
                <label htmlFor="ai-key" className="label">
                  FreeAI API key
                </label>
                <input
                  id="ai-key"
                  type="password"
                  value={config.apiKey}
                  onChange={(e) => update("apiKey", e.target.value)}
                  className="input font-mono"
                  placeholder="sk-freeai-..."
                  autoComplete="off"
                  spellCheck={false}
                  disabled={!loaded}
                />
              </div>

              <div>
                <label htmlFor="ai-base-url" className="label">
                  API base URL
                </label>
                <input
                  id="ai-base-url"
                  type="url"
                  value={config.baseUrl}
                  onChange={(e) => update("baseUrl", e.target.value)}
                  className="input"
                  placeholder={DEFAULT_AI_CONFIG.baseUrl}
                  disabled={!loaded}
                />
              </div>

              <div>
                <label htmlFor="ai-model" className="label">
                  Model
                </label>
                <select
                  id="ai-model"
                  value={config.model}
                  onChange={(e) => update("model", e.target.value)}
                  className="input"
                  disabled={!loaded}
                >
                  {!isKnownModel(config.model) && config.model && (
                    <option value={config.model}>Saved model (may not work)</option>
                  )}
                  {AI_MODELS.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.name}
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-[12px] leading-[1.5] text-stone">
                  {AI_MODELS.find((model) => model.id === config.model)?.hint ??
                    "This saved model may not work with a free key."}{" "}
                  All choices in the list work with a free key.
                </p>
              </div>
            </div>
          </section>

          <section aria-labelledby="profile-heading" className="mt-8 border-t border-line pt-7">
            <h2 id="profile-heading" className="t-section">
              About you
            </h2>
            <p className="t-small mt-1.5 text-stone">
              The teacher uses this to pick words, examples, and depth.
            </p>

            <div className="mt-5 space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="learner-level" className="label">
                    Your level
                  </label>
                  <select
                    id="learner-level"
                    value={profile.level}
                    onChange={(e) => updateProfile("level", e.target.value as LearnerLevel)}
                    className="input"
                    disabled={!loaded}
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="learner-style" className="label">
                    Reply length
                  </label>
                  <select
                    id="learner-style"
                    value={profile.style}
                    onChange={(e) => updateProfile("style", e.target.value as LearnerStyle)}
                    className="input"
                    disabled={!loaded}
                  >
                    <option value="concise">Concise</option>
                    <option value="balanced">Balanced</option>
                    <option value="detailed">Detailed</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="learner-goal" className="label">
                  Your goal (optional)
                </label>
                <input
                  id="learner-goal"
                  type="text"
                  value={profile.goal}
                  onChange={(e) => updateProfile("goal", e.target.value)}
                  className="input"
                  placeholder="e.g., Get my first apartment and budget"
                  maxLength={200}
                  disabled={!loaded}
                />
              </div>

              {voiceOk && (
                <label
                  htmlFor="read-aloud"
                  className="flex cursor-pointer items-center justify-between gap-4 rounded-[16px] border border-line bg-night-2 px-4 py-3"
                >
                  <span>
                    <span className="block text-[14px] font-medium text-cream">
                      Read replies aloud
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-[1.5] text-stone">
                      Uses your browser&apos;s own voice. Off until you turn it on.
                    </span>
                  </span>
                  <input
                    id="read-aloud"
                    type="checkbox"
                    role="switch"
                    checked={profile.readAloud}
                    onChange={(e) => toggleReadAloud(e.target.checked)}
                    disabled={!loaded}
                    className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border border-line-strong bg-night transition-colors checked:border-cream checked:bg-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream disabled:opacity-60"
                  />
                </label>
              )}
            </div>
          </section>

          {saved && (
            <div
              role="status"
              className="mt-6 rounded-[16px] border border-line bg-night-2 px-4 py-3 text-[14px] text-[#a6c3a8]"
            >
              Settings saved in this browser.
            </div>
          )}

          {testResult && (
            <div
              role={testResult.ok ? "status" : "alert"}
              className="mt-6 rounded-[16px] border border-line bg-night-2 px-4 py-3 text-[14px] leading-[1.5]"
              style={{ color: testResult.ok ? "#a6c3a8" : "#e08a7a" }}
            >
              {testResult.message}
            </div>
          )}

          <div className="mt-7 flex flex-wrap items-center gap-2">
            <button type="submit" className="btn-primary" disabled={!loaded}>
              Save settings
            </button>
            <button
              type="button"
              onClick={handleTest}
              className="btn-secondary"
              disabled={!loaded || testing || !config.apiKey.trim()}
              title={!config.apiKey.trim() ? "Add a FreeAI API key first" : undefined}
            >
              {testing ? "Testing connection…" : "Test connection"}
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="btn-ghost ml-auto"
              disabled={!loaded}
            >
              Clear key
            </button>
          </div>
        </form>
      </div>
    </PageShell>
  )
}
