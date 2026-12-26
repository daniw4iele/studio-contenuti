import { useState } from 'react'
import { ChevronDown, ShieldCheck, Sparkles, RotateCcw } from 'lucide-react'
import { aiById, COMPLIANCE_DUTIES, COMPLIANCE_QUESTIONS } from '../lib/constants'
import { useStore } from '../lib/store'
import type { CheckAnswer, Compliance, Content } from '../lib/types'
import { cx, timeAgo } from '../lib/utils'

const TOTAL = COMPLIANCE_QUESTIONS.length + COMPLIANCE_DUTIES.length

export function checkSummary(c: Content) {
  const a = c.compliance_checks?.answers ?? {}
  const yes = COMPLIANCE_QUESTIONS.filter(q => a[q.id] === 'si')
  const answered = COMPLIANCE_QUESTIONS.filter(q => a[q.id] === 'si' || a[q.id] === 'no').length
  const duties = COMPLIANCE_DUTIES.filter(d => a[d.id] === true).length
  const done = answered + duties
  const complete = answered === COMPLIANCE_QUESTIONS.length && duties === COMPLIANCE_DUTIES.length
  return { yes, done, complete, passed: complete && yes.length === 0 }
}

export function ComplianceCheck({ c, save }: { c: Content; save: (p: Partial<Content>) => void }) {
  const { me, profiles } = useStore()
  const checks = c.compliance_checks ?? {}
  const answers = checks.answers ?? {}
  const sum = checkSummary(c)
  const byAi = aiById(checks.by)
  const byWho = byAi ? null : profiles.find(p => p.id === checks.by)
  const [open, setOpen] = useState(() => sum.done > 0 && !sum.passed || (['bozza', 'da_creare', 'da_approvare'].includes(c.status) && c.compliance !== 'superata'))

  const set = (id: string, v: CheckAnswer | boolean | undefined) => {
    const next = { ...answers }
    if (v === undefined) delete next[id]; else next[id] = v
    save({ compliance_checks: { answers: next, by: me?.id ?? undefined, at: new Date().toISOString() } })
  }
  const setStatus = (s: Compliance) => save({ compliance: s })

  let verdict: { tone: string; text: string; actions: { label: string; s: Compliance }[] }
  if (!sum.complete && sum.yes.length === 0) {
    verdict = { tone: 'neutral', text: `Mancano ${TOTAL - sum.done} risposte. Il contenuto passa se tutte le domande sono «no» e i due obblighi sono rispettati.`, actions: [] }
  } else if (sum.yes.length > 0) {
    verdict = {
      tone: 'warn',
      text: `«Sì» su: ${sum.yes.map(q => q.short.toLowerCase()).join(', ')}. Riscrivere in forma più generica; se non si riesce senza snaturarlo, segnarlo come dubbio per la compliance.`,
      actions: [{ label: 'Da riscrivere', s: 'da_riscrivere' }, { label: 'Dubbio', s: 'dubbio' }],
    }
  } else {
    verdict = { tone: 'ok', text: 'Tutte «no» e obblighi rispettati: pronto per il controllo finale di Daniele.', actions: [{ label: 'Segna come superata', s: 'superata' }] }
  }
  if (byAi && sum.done > 0) verdict.actions = verdict.actions.filter(a => a.s !== 'superata')

  return (
    <section className={cx('sec ccheck', open && 'open')}>
      <button className="sec-head ccheck-head" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <ShieldCheck size={15} className={cx('ccheck-icon', sum.passed && 'ok', sum.yes.length > 0 && 'warn')} />
        <h4>Controllo compliance</h4>
        <span className={cx('count', sum.passed && 'count-ok', sum.yes.length > 0 && 'count-warn')}>{sum.done}/{TOTAL}</span>
        <ChevronDown size={16} className="chev" />
      </button>

      {open && (
        <div className="ccheck-body">
          {byAi && sum.done > 0 && (
            <div className="ccheck-ai" style={{ ['--ai' as any]: byAi.color }}><Sparkles size={13} />Precompilata da {byAi.name}: rileggete e confermate ogni risposta toccandola.</div>
          )}
          <ol className="cq-list">
            {COMPLIANCE_QUESTIONS.map(q => {
              const v = answers[q.id]
              return (
                <li key={q.id} className={cx('cq', v === 'si' && 'cq-yes', v === 'no' && 'cq-no')}>
                  <span className="cq-n">{q.id}</span>
                  <span className="cq-text">{q.text}</span>
                  <span className="seg cq-seg">
                    <button className={cx(v === 'no' && 'on no')} onClick={() => set(q.id, v === 'no' ? undefined : 'no')}>No</button>
                    <button className={cx(v === 'si' && 'on si')} onClick={() => set(q.id, v === 'si' ? undefined : 'si')}>Sì</button>
                  </span>
                </li>
              )
            })}
          </ol>
          <div className="cq-duties">
            <div className="cq-sub">Obblighi di forma</div>
            {COMPLIANCE_DUTIES.map(d => (
              <label key={d.id} className="cq-duty">
                <input type="checkbox" checked={answers[d.id] === true} onChange={e => set(d.id, e.target.checked ? true : undefined)} />
                <span>{d.text}</span>
              </label>
            ))}
          </div>

          <div className={cx('ccheck-verdict', 'v-' + verdict.tone)}>
            <p>{verdict.text}</p>
            {verdict.actions.length > 0 && (
              <div className="ccheck-actions">
                {verdict.actions.map(a => (
                  <button key={a.s} className={cx('btn', a.s === 'superata' ? 'btn-primary' : 'btn-quiet', c.compliance === a.s && 'is-set')}
                    disabled={c.compliance === a.s} onClick={() => setStatus(a.s)}>
                    {c.compliance === a.s ? `✓ ${a.label === 'Segna come superata' ? 'Superata' : a.label}` : a.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="ccheck-foot muted-text small">
            {checks.at ? <>Compilata {byAi ? `da ${byAi.name}` : byWho ? `da ${byWho.display_name}` : ''} {timeAgo(checks.at)}</> : 'Nessuna risposta ancora'}
            {sum.done > 0 && <button className="link-btn" onClick={() => save({ compliance_checks: {} })}><RotateCcw size={12} /> Azzera</button>}
            <span className="ccheck-note">Non sostituisce il giudizio di Daniele. Mai scrivere «approvato dalla compliance».</span>
          </div>
        </div>
      )}
    </section>
  )
}
