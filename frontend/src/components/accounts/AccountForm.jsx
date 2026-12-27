// Add or edit an online account. Pasting a profile link fills in the
// platform and username (utils/onlineAccounts.js).
import { useEffect, useId, useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { onlineAccountsAPI, casesAPI } from '../../utils/api';
import { useData } from '../../contexts/DataContext';
import { useProject } from '../../contexts/ProjectContext';
import { PLATFORMS, platformFor } from '../../utils/platforms';
import { localToday } from '../../utils/format';
import {
  ACCOUNT_DATES, ACCOUNT_STATUSES, accountDraft, accountPayload, accountProblem, changeDraft, ownerName, replacedUsername,
} from '../../utils/onlineAccounts';
import { LinkDetailFields } from '../links/LinkDetails';
import PlatformIcon from './PlatformIcon';
import OwnerFields from './OwnerFields';

// preset: the owner a new account starts with ({ person_id | business_id, project_id }).
const AccountForm = ({ account = null, preset = null, onClose }) => {
  const { t } = useTranslation();
  const id = useId();
  const { accountsChanged } = useData();
  const { activeProjectId } = useProject();
  const projectId = account?.project_id ?? preset?.project_id ?? activeProjectId;
  const [draft, setDraft] = useState(() => accountDraft(account || preset));
  const [cases, setCases] = useState([]);
  const [error, setError] = useState(null);
  const [same, setSame] = useState(null); // the same account, already stored
  const [saving, startSaving] = useTransition();

  useEffect(() => {
    if (!projectId) return;
    casesAPI.getAll({ project_id: projectId }).then(setCases).catch(() => {});
  }, [projectId]);

  const set = (key, value) => { setDraft((d) => changeDraft(d, key, value)); setSame(null); setError(null); };
  const replaced = replacedUsername(account, draft);

  const submit = (e) => {
    e.preventDefault();
    const problem = accountProblem(draft);
    if (problem) { setError(t(`onlineAccounts.errors.${problem}`)); return; }
    if (!projectId) { setError(t('onlineAccounts.errors.project')); return; }
    setError(null);
    startSaving(async () => {
      const payload = accountPayload(draft, account, localToday());
      try {
        // Told once: the same account can really belong to two people.
        if (payload.username && !same) {
          const found = await onlineAccountsAPI.getAll({ project_id: projectId, platform: payload.platform, username: payload.username });
          const others = found.data.filter((a) => a.id !== account?.id);
          if (others.length) { setSame(others); return; }
        }
        if (account) await onlineAccountsAPI.update(account.id, payload);
        else await onlineAccountsAPI.create({ ...payload, project_id: projectId });
      } catch (err) {
        setError(err.message);
        return;
      }
      accountsChanged();
      onClose();
    });
  };

  const label = 'block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1';
  const input = 'input-base w-full';
  const field = (key, props = {}) => (
    <div className={props.wide ? 'sm:col-span-2' : ''}>
      <label className={label} htmlFor={`${id}-${key}`}>{t(`onlineAccounts.fields.${key}`)}</label>
      <input id={`${id}-${key}`} value={draft[key]} onChange={(e) => set(key, e.target.value)} dir={props.dir || 'ltr'} maxLength={props.max || 255} placeholder={props.placeholder} list={props.list} autoComplete="off" autoFocus={props.autoFocus} className={input} />
    </div>
  );

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-2 md:p-4">
      <div role="dialog" aria-modal="true" aria-label={t(account ? 'onlineAccounts.editTitle' : 'onlineAccounts.addTitle')} className="bg-white dark:bg-slate-800 rounded-lg shadow-2xl border border-gray-200 dark:border-slate-700 w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="p-4 md:p-5 border-b border-gray-200 dark:border-slate-700 flex justify-between items-center">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-x-2"><PlatformIcon platform={platformFor(draft.platform)?.id} className="w-5 h-5 shrink-0" />{t(account ? 'onlineAccounts.editTitle' : 'onlineAccounts.addTitle')}</h2>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:text-slate-400 dark:hover:bg-slate-700"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={submit} className="flex flex-col min-h-0">
          <div className="p-4 md:p-5 overflow-y-auto space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {field('url', { wide: true, max: 2000, placeholder: 'https://', autoFocus: !account })}
              <p className="sm:col-span-2 -mt-2 text-xs text-gray-600 dark:text-slate-400">{t('onlineAccounts.urlHint')}</p>
              {field('platform', { list: `${id}-platforms`, max: 100, dir: 'auto' })}
              {field('username')}
              <datalist id={`${id}-platforms`}>{PLATFORMS.map((p) => <option key={p.id} value={p.name} />)}</datalist>
              {replaced && (
                <label className="sm:col-span-2 flex items-center gap-x-2 text-sm text-gray-700 dark:text-slate-300">
                  <input type="checkbox" checked={draft.keepOld} onChange={(e) => set('keepOld', e.target.checked)} />{t('onlineAccounts.keepOld', { name: replaced })}
                </label>
              )}
              <OwnerFields id={id} projectId={projectId} owner={draft.owner} ownerId={draft.owner_id} currentName={account ? ownerName(account) : ''} onChange={(owner, ownerId) => { set('owner', owner); set('owner_id', ownerId); }} />
            </div>
            <LinkDetailFields draft={draft.details} onChange={(details) => set('details', details)} dates={false} title={t('onlineAccounts.evidenceTitle')} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {field('display_name', { dir: 'auto' })}
              <div>
                <label className={label} htmlFor={`${id}-status`}>{t('onlineAccounts.status')}</label>
                <select id={`${id}-status`} value={draft.status} onChange={(e) => set('status', e.target.value)} className={input}>
                  {ACCOUNT_STATUSES.map((s) => <option key={s} value={s}>{t(`onlineAccounts.statuses.${s}`)}</option>)}
                </select>
              </div>
              {field('linked_email')}
              {field('linked_phone', { max: 100 })}
              {field('platform_user_id')}
              <div>
                <label className={label} htmlFor={`${id}-case`}>{t('onlineAccounts.case')}</label>
                <select id={`${id}-case`} value={draft.case_id} onChange={(e) => set('case_id', e.target.value)} className={input}>
                  <option value="">{t('common.nonePlaceholder')}</option>
                  {cases.map((c) => <option key={c.id} value={c.id}>{c.case_name}</option>)}
                </select>
              </div>
              {ACCOUNT_DATES.map((k) => <div key={k}>{field(k, { max: 10, placeholder: '2024-06' })}</div>)}
            </div>
            <p className="text-xs text-gray-600 dark:text-slate-400">{t('linkDetails.dateHint')}</p>
            <div>
              <label className={label} htmlFor={`${id}-notes`}>{t('onlineAccounts.notes')}</label>
              <textarea id={`${id}-notes`} rows={3} maxLength={10000} dir="auto" value={draft.notes} onChange={(e) => set('notes', e.target.value)} className={input} />
            </div>
          </div>
          <div className="p-4 border-t border-gray-200 dark:border-slate-700 space-y-3">
            {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
            {same && <p className="text-sm text-amber-800 dark:text-amber-300" role="alert">{t('onlineAccounts.sameAccount', { owner: same.map((a) => ownerName(a) || t('onlineAccounts.ownerUnknown')).join(', ') })}</p>}
            <div className="flex justify-end gap-x-3">
              <button type="button" onClick={onClose} className="btn btn-ghost px-4 py-2">{t('common.cancel')}</button>
              <button type="submit" disabled={saving} className="btn btn-primary px-4 py-2 disabled:opacity-60">{saving ? t('common.saving') : t(same ? 'onlineAccounts.saveAnyway' : 'common.save')}</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AccountForm;
