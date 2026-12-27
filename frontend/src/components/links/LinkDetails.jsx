// The evidence behind a link and when it held, to read (LinkDetails) and to
// fill in (LinkDetailFields). Used by the person form, the person details and
// the graph.
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { formatDate } from '../../utils/format';
import { VERIFICATIONS, hasLinkDetails, isWebUrl, linkDraftProblem } from '../../utils/linkDetails';

const TONES = {
  unverified: 'bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-slate-300',
  confirmed: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  disputed: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  refuted: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
};
const chip = 'text-xs px-1.5 py-0.5 rounded-sm';

// "1998" and "2011-03" stay as written; a full date follows the language.
const shown = (date) => (date?.length === 10 ? formatDate(date) : date);

export function LinkDetails({ link, compact = false }) {
  const { t } = useTranslation();
  if (!hasLinkDetails(link)) return null;
  const { confidence, verification, valid_from: from, valid_to: to } = link;
  const evidence = link.evidence || [];
  const period = from && to ? t('linkDetails.fromTo', { from: shown(from), to: shown(to) })
    : from ? t('linkDetails.since', { from: shown(from) }) : to ? t('linkDetails.until', { to: shown(to) }) : null;
  return (
    <div className="mt-1.5 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {verification && <span className={`${chip} ${TONES[verification] || TONES.unverified}`}>{t(`linkDetails.verifications.${verification}`)}</span>}
        {confidence != null && <span className={`${chip} ${TONES.unverified} tabular-nums`}>{t('linkDetails.sure', { value: confidence })}</span>}
        {period && <span className={`${chip} ${TONES.unverified}`}>{period}</span>}
        {compact && evidence.length > 0 && <span className={`${chip} ${TONES.unverified}`}>{t('linkDetails.evidenceCount', { count: evidence.length })}</span>}
      </div>
      {!compact && evidence.length > 0 && (
        <ul className="space-y-1.5" aria-label={t('linkDetails.evidence')}>
          {evidence.map((e, i) => (
            <li key={i} className="text-sm border-s-2 border-gray-300 dark:border-slate-600 ps-2 text-gray-700 dark:text-slate-300 break-words">
              {isWebUrl(e.url)
                ? <a href={e.url} target="_blank" rel="noopener noreferrer" className="text-accent-ink hover:underline"><bdi>{e.source}</bdi> <ExternalLink className="inline w-3 h-3" /></a>
                : <bdi>{e.source}</bdi>}
              {e.date && <span className="text-xs text-gray-600 dark:text-slate-400"> · {shown(e.date)}</span>}
              {e.contradicts && <span className={`ms-1.5 ${chip} ${TONES.disputed}`}>{t('linkDetails.contradicts')}</span>}
              {e.note && <p className="text-xs text-gray-600 dark:text-slate-400 whitespace-pre-wrap" dir="auto">{e.note}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// draft: linkDraft() values. Folded until opened, or when there is something.
// dates: whether to ask from when to when it held; title: the fold's name.
export function LinkDetailFields({ draft, onChange, open = false, dates = true, title = null }) {
  const { t } = useTranslation();
  const id = useId();
  const problem = linkDraftProblem(draft);
  const set = (patch) => onChange({ ...draft, ...patch });
  const setEvidence = (i, patch) => set({ evidence: draft.evidence.map((e, n) => (n === i ? { ...e, ...patch } : e)) });
  const label = 'block text-xs font-medium text-gray-600 dark:text-slate-400 mb-0.5';
  const input = 'input-base py-1.5 w-full';
  const field = (key, text, control) => <div><label className={label} htmlFor={`${id}-${key}`}>{text}</label>{control}</div>;
  return (
    <details open={open} className="rounded-lg border border-gray-200 dark:border-slate-700 px-3 py-2">
      <summary className="cursor-pointer text-sm text-gray-700 dark:text-slate-300">{title || t('linkDetails.title')}</summary>
      <div className="mt-2 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {field('status', t('linkDetails.status'), (
            <select id={`${id}-status`} value={draft.verification} onChange={(e) => set({ verification: e.target.value })} className={input}>
              <option value="">{t('linkDetails.notSet')}</option>
              {VERIFICATIONS.map((v) => <option key={v} value={v}>{t(`linkDetails.verifications.${v}`)}</option>)}
            </select>
          ))}
          {field('confidence', t('linkDetails.confidence'), (
            <input id={`${id}-confidence`} type="number" min="0" max="100" step="1" value={draft.confidence} onChange={(e) => set({ confidence: e.target.value })} className={input} />
          ))}
          {dates && field('from', t('linkDetails.from'), (
            <input id={`${id}-from`} value={draft.valid_from} onChange={(e) => set({ valid_from: e.target.value })} placeholder="1998-06" maxLength={10} dir="ltr" className={input} />
          ))}
          {dates && field('to', t('linkDetails.to'), (
            <input id={`${id}-to`} value={draft.valid_to} onChange={(e) => set({ valid_to: e.target.value })} placeholder="2011" maxLength={10} dir="ltr" className={input} />
          ))}
        </div>
        {dates && <p className="text-xs text-gray-600 dark:text-slate-400">{t('linkDetails.dateHint')}</p>}
        {draft.evidence.map((e, i) => (
          <fieldset key={i} className="space-y-1.5 border-s-2 border-gray-300 dark:border-slate-600 ps-2">
            <legend className="sr-only">{t('linkDetails.evidenceNumber', { number: i + 1 })}</legend>
            <div className="flex gap-2">
              <input value={e.source || ''} onChange={(x) => setEvidence(i, { source: x.target.value })} aria-label={t('linkDetails.source')} placeholder={t('linkDetails.source')} maxLength={500} dir="auto" className={input} />
              <button type="button" onClick={() => set({ evidence: draft.evidence.filter((_, n) => n !== i) })} aria-label={t('linkDetails.removeEvidence')} title={t('linkDetails.removeEvidence')} className="shrink-0 p-1.5 text-red-600 hover:text-red-700 dark:text-red-400">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-2">
              <input value={e.url || ''} onChange={(x) => setEvidence(i, { url: x.target.value })} aria-label={t('linkDetails.url')} placeholder="https://" maxLength={2000} dir="ltr" className={input} />
              <input value={e.date || ''} onChange={(x) => setEvidence(i, { date: x.target.value })} aria-label={t('linkDetails.evidenceDate')} placeholder={t('linkDetails.evidenceDate')} maxLength={10} className={`${input} max-w-[8rem]`} />
            </div>
            <textarea value={e.note || ''} onChange={(x) => setEvidence(i, { note: x.target.value })} aria-label={t('linkDetails.says')} placeholder={t('linkDetails.says')} maxLength={5000} rows={2} dir="auto" className={input} />
            <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-slate-300">
              <input type="checkbox" checked={Boolean(e.contradicts)} onChange={(x) => setEvidence(i, { contradicts: x.target.checked })} />
              {t('linkDetails.contradictsLabel')}
            </label>
          </fieldset>
        ))}
        <button type="button" onClick={() => set({ evidence: [...draft.evidence, {}] })} className="btn btn-ghost px-2.5 py-1.5 text-xs flex items-center gap-x-1">
          <Plus className="w-3.5 h-3.5" />{t('linkDetails.addEvidence')}
        </button>
        {problem && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{t(`linkDetails.errors.${problem}`)}</p>}
      </div>
    </details>
  );
}
