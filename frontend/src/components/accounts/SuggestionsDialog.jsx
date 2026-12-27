// Who may belong together, one suggestion at a time with its reasons.
// Accepting sets an account's owner or links two people; dismissing is
// remembered for the project.
import { useEffect, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Building2, KeyRound, User, X } from 'lucide-react';
import PlatformIcon from './PlatformIcon';
import { usernamesAPI } from '../../utils/api';
import { useData } from '../../contexts/DataContext';
import { formatPersonName } from '../../utils/personName';
import { accountTitle } from '../../utils/onlineAccounts';
import { reasonText } from '../../utils/usernameLinks';
import { useModelOptions } from '../../utils/useModelOptions';
import { optionLabel } from '../../utils/optionLabels';
import { CONNECTION_TYPES } from '../../utils/constants';
import { ProfileLink } from './AccountCard';

const TONE = {
  strong: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  medium: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  weak: 'bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-slate-300',
};
const ICON = { person: User, business: Building2, leaked_credential: KeyRound };

const Side = ({ side }) => {
  const Icon = ICON[side.type] || PlatformIcon;
  const name = side.type === 'person' ? formatPersonName(side, `#${side.id}`) : side.type === 'business' ? side.name
    : side.type === 'leaked_credential' ? [side.login, side.service].filter(Boolean).join(' · ') : accountTitle(side);
  return (
    <span className="flex items-center gap-x-1.5 min-w-0">
      <Icon {...(Icon === PlatformIcon ? { platform: side.platform } : {})} className="w-4 h-4 shrink-0 text-gray-500 dark:text-slate-400" /><bdi className="font-medium text-gray-900 dark:text-slate-100 break-words min-w-0">{name}</bdi>
      {side.url && <span className="text-xs max-w-40"><ProfileLink url={side.url} /></span>}
    </span>
  );
};

const Suggestion = ({ s, types, projectId, onDone, onError }) => {
  const { t } = useTranslation();
  const [type, setType] = useState('associate');
  const [busy, start] = useTransition();
  // An account or a leaked login gets its owner; two owners get a link.
  const ownerless = s.b.type === 'online_account' || s.b.type === 'leaked_credential';
  const reasons = s.reasons.map((r) => reasonText(t, r));
  const run = (work, linked) => start(async () => {
    try { await work(); } catch (err) { onError(err.message); return; }
    onDone(s, linked);
  });
  const accept = () => run(() => usernamesAPI.accept({ project_id: projectId, id: s.id, note: reasons.join('. '), ...(ownerless ? {} : { relationship_type: type }) }), !ownerless);
  const button = 'btn px-3 py-1.5 text-sm disabled:opacity-60';
  return (
    <li className="rounded-lg border border-gray-200 dark:border-slate-700 p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0"><Side side={s.a} /><Side side={s.b} /></div>
        <span className={`text-xs px-2 py-0.5 rounded-sm shrink-0 ${TONE[s.strength]}`}>{t(`usernames.strength.${s.strength}`)}</span>
      </div>
      <ul className="mt-2 list-disc ps-5 text-gray-700 dark:text-slate-300 break-words">{reasons.map((r, i) => <li key={i}><bdi>{r}</bdi></li>)}</ul>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {s.dismissed
          ? <button type="button" disabled={busy} onClick={() => run(() => usernamesAPI.dismiss(projectId, [s.id], false))} className={`${button} btn-secondary`}>{t('usernames.restore')}</button>
          : (
            <>
              <button type="button" disabled={busy} onClick={() => run(() => usernamesAPI.dismiss(projectId, [s.id]))} className={`${button} btn-ghost`}>{t('usernames.dismiss')}</button>
              {!ownerless && (
                <span className="w-36"><select value={type} onChange={(e) => setType(e.target.value)} aria-label={t('usernames.linkType')} className="input-base w-full py-1.5 text-sm">
                  {types.map((o) => <option key={o.value} value={o.value}>{optionLabel(t, 'connection_type', o.value, o.label)}</option>)}
                </select></span>
              )}
              <button type="button" disabled={busy} onClick={accept} className={`${button} btn-primary`}>{t(ownerless ? 'usernames.setOwner' : 'usernames.link')}</button>
            </>
          )}
      </div>
    </li>
  );
};

const SuggestionsDialog = ({ projectId, about = null, onClose }) => {
  const { t } = useTranslation();
  const { accountsVersion, accountsChanged, fetchPeople } = useData();
  const types = useModelOptions('connection_type', CONNECTION_TYPES);
  const [dismissed, setDismissed] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const query = JSON.stringify({ ...about, project_id: projectId, limit: 100, ...(dismissed ? { dismissed: 'true' } : {}) });
  useEffect(() => {
    let cancelled = false;
    usernamesAPI.suggestions(JSON.parse(query)).then((r) => { if (!cancelled) setResult({ ...r, query }); })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [query, accountsVersion]);

  const done = (s, linked) => {
    setError(null);
    setResult((r) => ({ ...r, data: r.data.filter((x) => x.id !== s.id) }));
    if (linked) fetchPeople(0);
    accountsChanged(); // the lists, counts and this dialog load again
  };
  const list = result?.query === query ? result : null;
  return createPortal(
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-60 p-2 md:p-4">
      <div role="dialog" aria-modal="true" aria-label={t('usernames.suggestionsTitle')} className="bg-white dark:bg-slate-800 rounded-lg shadow-2xl border border-gray-200 dark:border-slate-700 w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="p-4 border-b border-gray-200 dark:border-slate-700 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-100">{t('usernames.suggestionsTitle')}</h2>
            <p className="text-sm text-gray-600 dark:text-slate-400 mt-1">{t('usernames.suggestionsHint')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:text-slate-400 dark:hover:bg-slate-700"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{t('usernames.error', { message: error })}</p>}
          {!list && !error && <p className="text-sm text-gray-600 dark:text-slate-400">{t('common.loading')}</p>}
          {list?.data.length === 0 && <p className="text-sm text-gray-600 dark:text-slate-400">{t(dismissed ? 'usernames.noneDismissed' : 'usernames.none')}</p>}
          {list && list.meta.total > list.data.length && list.data.length >= 100 && <p className="text-xs text-gray-600 dark:text-slate-400">{t('usernames.more', { shown: list.data.length, total: list.meta.total })}</p>}
          {list && <ul className="space-y-3">{list.data.map((s) => <Suggestion key={s.id} s={s} types={types} projectId={projectId} onDone={done} onError={setError} />)}</ul>}
        </div>
        <div className="p-3 border-t border-gray-200 dark:border-slate-700 flex justify-between gap-3">
          <button type="button" onClick={() => setDismissed((d) => !d)} className="btn btn-ghost px-3 py-1.5 text-sm">{dismissed ? t('usernames.showOpen') : t('usernames.showDismissed', { count: list?.meta.dismissed ?? 0 })}</button>
          <button type="button" onClick={onClose} className="btn btn-secondary px-3 py-1.5 text-sm">{t('common.close')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default SuggestionsDialog;
