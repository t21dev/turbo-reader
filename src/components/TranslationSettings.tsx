import { useEffect, useState } from "react"
import { openUrl } from "@tauri-apps/plugin-opener"
import { ExternalLink } from "lucide-react"
import { Row, Switch } from "@/components/BackgroundPrefs"
import { api, type TranslationService } from "@/lib/api"
import { t } from "@/lib/i18n"
import { TRANSLATION_GUIDE } from "@/lib/translate"
import { cn } from "@/lib/utils"

const INPUT =
  "h-8 min-w-0 rounded-md border border-input bg-secondary px-2.5 font-mono text-[12px] outline-hidden placeholder:font-sans placeholder:text-subtle focus:border-system"
const BUTTON =
  "row flex h-8 shrink-0 items-center justify-center border border-border px-3 text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"

/** Settings > Reading > Translation: the switch, which service does the work,
    and the reader's own Azure key. */
export function TranslationSettings({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const [service, setService] = useState<TranslationService | null>(null)
  const [key, setKey] = useState("")
  const [region, setRegion] = useState("")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.translationService().then(setService, (err) => setError(String(err)))
  }, [])

  async function change(what: Promise<void>) {
    setError(null)
    try {
      await what
      setService(await api.translationService())
      setKey("")
      setRegion("")
    } catch (err) {
      setError(String(err))
    }
  }

  return (
    <div className="space-y-4">
      <Row
        id="translate-articles"
        title={t("Translate articles")}
        detail={t(
          "Adds Translate to the article toolbar. An article's text is sent to the service below only when you translate it.",
        )}
      >
        <Switch on={on} labelledBy="translate-articles" onToggle={onToggle} />
      </Row>

      <div>
        <p className="text-[11.5px] leading-relaxed text-subtle">
          {service?.azure
            ? t("Uses Azure Translator with your key.")
            : t(
                "Uses Google Translate by default, through a free public address that Google does not guarantee and may block at times. For a more reliable service, add your own Azure Translator key.",
              )}
        </p>
        <button
          type="button"
          onClick={() => void openUrl(TRANSLATION_GUIDE)}
          className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-system hover:underline"
        >
          {t("How to get a key, step by step")}
          <ExternalLink size={11} />
        </button>
      </div>

      {on && service?.azure && (
        <div className="flex items-center justify-between gap-4">
          <p className="min-w-0 truncate text-[12px] text-muted-foreground">
            {t("Azure key saved")}
            {service.region && ` · ${service.region}`}
          </p>
          <button type="button" onClick={() => void change(api.clearTranslationKey())} className={BUTTON}>
            {t("Remove key")}
          </button>
        </div>
      )}
      {on && service && !service.azure && (
        <form
          className="flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            void change(api.setTranslationKey(key, region))
          }}
        >
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder={t("Azure Translator key")}
            aria-label={t("Azure Translator key")}
            autoComplete="off"
            className={cn(INPUT, "flex-1")}
          />
          <input
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            placeholder={t("Region, if not Global")}
            aria-label={t("Region, if not Global")}
            spellCheck={false}
            autoComplete="off"
            className={cn(INPUT, "w-[150px]")}
          />
          <button type="submit" disabled={!key.trim()} className={BUTTON}>
            {t("Save")}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-[11.5px] leading-relaxed text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
