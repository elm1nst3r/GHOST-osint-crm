// Add or edit a leaked credential. A stored password isn't filled in: left
// empty, it stays.
import { useEffect, useId, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { KeyRound, X } from 'lucide-react';
import { leakedCredentialsAPI, onlineAccountsAPI } from '../../utils/api';
import { accountTitle, ownerName } from '../../utils/onlineAccounts';
import { HASH_TYPES, LEAK_KINDS, LEAK_VERIFICATIONS, leakDraft, leakPayload, leakProblem } from '../../utils/leakedCredentials';
import OwnerFields from '../accounts/OwnerFields';

// preset: what a new one starts with ({ person_id | business_id, account_id, login, … }).
const LeakForm = ({ credential = null, preset = null, projectId, onSaved, onClose }) => {
  const { t } = useTranslation();
  const id = useId();
  const [draft, setDraft] = useState(() => leakDraft(credential || preset));
  const [accounts, setAccounts] = useState([]);
  const [error, setError] = useState(null);
  const [saving, startSaving] = useTransition();
  useEffect(() => { onlineAccountsAPI.getAll({ project_id: projectId, limit: 1000 }).then((r) => setAccounts(r.data)).catch(() => {}); }, [projectId]);

  const change = (values) => { setDraft((d) => ({ ...d, ...values })); setError(null); };
  // An account that has an owner decides whose login it is.
  const chooseAccount = (value) => {
    const a = accounts.find((x) => String(x.id) === value);
    change({ account_id: value, ...(a?.person_id || a?.business_id ? { owner: a.person_id ? 'person' : 'business', owner_id: a.person_id || a.business_id } : {}) });
  };
  const own = (a) => !draft.owner_id || String(a[`${draft.owner}_id`]) === String(draft.owner_id) || (!a.person_id && !a.business_id) || String(a.id) === String(draft.account_id);

  const submit = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const problem = leakProblem(draft, credential);
    if (problem) { setError(t(`leaks.errors.${problem}`)); return; }
    startSaving(async () => {
      try {
        if (credential) await leakedCredentialsAPI.update(credential.id, leakPayload(draft));
        else await leakedCredentialsAPI.create({ ...leakPayload(draft), project_id: projectId });
      } catch (err) {
        setError(err.message);
        return;
      }
      onSaved();
      onClose();
    });
  };

  const label = 'block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1';
  const field = (key, props = {}) => (
    <div>
      <label className={label} htmlFor={`${id}-${key}`}>{t(`leaks.fields.${key}`)}</label>
      <input id={`${id}-${key}`} value={draft[key]} onChange={(e) => change({ [key]: e.target.value })} dir={props.dir || 'auto'} maxLength={props.max || 255} placeholder={props.placeholder} list={props.list} autoComplete="off" autoFocus={props.autoFocus} className="input-base w-full" />
    </div>
  );
  const select = (key, options) => (
    <div>
      <label className={label} htmlFor={`${id}-${key}`}>{t(`leaks.fields.${key}`)}</label>
      <select id={`${id}-${key}`} value={draft[key]} onChange={(e) => change({ [key]: e.target.value })} className="input-base w-full">
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </div>
  );
  const title = t(credential ? 'leaks.editTitle' : 'leaks.addTitle');
  return createPortal(
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-60 p-2 md:p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className="bg-white dark:bg-slate-800 rounded-lg shadow-2xl border border-gray-200 dark:border-slate-700 w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="p-4 md:p-5 border-b border-gray-200 dark:border-slate-700 flex justify-between items-center">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-x-2"><KeyRound className="w-5 h-5" />{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:text-slate-400 dark:hover:bg-slate-700"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={submit} autoComplete="off" className="flex flex-col min-h-0">
          <div className="p-4 md:p-5 overflow-y-auto space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {field('login', { dir: 'ltr', autoFocus: !credential })}
              {field('service', { placeholder: 'example.com' })}
              {select('kind', LEAK_KINDS.map((k) => [k, t(`leaks.kindOptions.${k}`)]))}
              {draft.kind === 'hash' && field('hash_type', { dir: 'ltr', max: 50, list: `${id}-hashes` })}
              <datalist id={`${id}-hashes`}>{HASH_TYPES.map((h) => <option key={h} value={h} />)}</datalist>
              {draft.kind !== 'none' && (
                <div className={draft.kind === 'hash' ? 'sm:col-span-2' : ''}>
                  <label className={label} htmlFor={`${id}-secret`}>{t(`leaks.kinds.${draft.kind}`)}</label>
                  <input id={`${id}-secret`} value={draft.secret} onChange={(e) => change({ secret: e.target.value })} dir="ltr" maxLength={4000} spellCheck={false} autoCapitalize="off" autoComplete="off"
                    placeholder={credential?.kind === draft.kind ? t('leaks.keepSecret') : ''} className="input-base w-full font-mono" />
                </div>
              )}
              {field('leak_name', { placeholder: 'Collection #1' })}
              {field('leak_date', { dir: 'ltr', max: 10, placeholder: '2019-01' })}
              {field('found_in', { max: 500 })}
              {field('found_on', { dir: 'ltr', max: 10, placeholder: '2024-06-15' })}
              <OwnerFields id={id} projectId={projectId} owner={draft.owner} ownerId={draft.owner_id} currentName={credential ? ownerName(credential) : ''} onChange={(owner, ownerId) => change({ owner, owner_id: ownerId, account_id: '' })} />
              <div>
                <label className={label} htmlFor={`${id}-account`}>{t('leaks.fields.account')}</label>
                <select id={`${id}-account`} value={draft.account_id} onChange={(e) => chooseAccount(e.target.value)} className="input-base w-full">
                  <option value="">{t('common.nonePlaceholder')}</option>
                  {accounts.filter(own).map((a) => <option key={a.id} value={a.id}>{accountTitle(a)}</option>)}
                </select>
              </div>
              {select('verification', [['', t('common.nonePlaceholder')], ...LEAK_VERIFICATIONS.map((v) => [v, t(`linkDetails.verifications.${v}`)])])}
            </div>
            <p className="text-xs text-gray-600 dark:text-slate-400">{t('linkDetails.dateHint')}</p>
            <div>
              <label className={label} htmlFor={`${id}-notes`}>{t('onlineAccounts.notes')}</label>
              <textarea id={`${id}-notes`} rows={3} maxLength={10000} dir="auto" value={draft.notes} onChange={(e) => change({ notes: e.target.value })} className="input-base w-full" />
              <p className="mt-1 text-xs text-gray-600 dark:text-slate-400">{t('leaks.notesHint')}</p>
            </div>
          </div>
          <div className="p-4 border-t border-gray-200 dark:border-slate-700 space-y-3">
            {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
            <div className="flex justify-end gap-x-3">
              <button type="button" onClick={onClose} className="btn btn-ghost px-4 py-2">{t('common.cancel')}</button>
              <button type="submit" disabled={saving} className="btn btn-primary px-4 py-2 disabled:opacity-60">{saving ? t('common.saving') : t('common.save')}</button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};

export default LeakForm;
