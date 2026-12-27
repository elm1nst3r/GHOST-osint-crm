// Leaked credentials of a person, business or account, or of the project.
// Shown only while an admin has them switched on.
import { useEffect, useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyRound, Plus, Search } from 'lucide-react';
import { leakedCredentialsAPI } from '../../utils/api';
import { useData } from '../../contexts/DataContext';
import { LEAK_KINDS } from '../../utils/leakedCredentials';
import LeakCard from './LeakCard';
import LeakForm from './LeakForm';

const PAGE = 60;
const EMPTY = { q: '', kind: '', owner: '', reused: '' };

// about: { person_id | business_id | account_id }; without it, the whole
// project with filters. preset: what a new one starts with.
const LeakList = ({ projectId, about = null, preset = about }) => {
  const { t } = useTranslation();
  const { accountsVersion, accountsChanged } = useData();
  const [filters, setFilters] = useState(EMPTY);
  const [result, setResult] = useState(null);
  const [form, setForm] = useState(null); // { credential } or {}
  const [loadingMore, startLoading] = useTransition();
  const params = { ...about, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), project_id: projectId, limit: about ? 1000 : PAGE };
  const query = JSON.stringify(params);
  useEffect(() => {
    let cancelled = false;
    const handle = setTimeout(() => {
      leakedCredentialsAPI.getAll(JSON.parse(query))
        .then((r) => { if (!cancelled) setResult(r); })
        .catch((err) => { if (!cancelled) setResult({ data: [], meta: { total: 0 }, error: err.message }); });
    }, 200);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [query, accountsVersion]);
  const more = () => startLoading(async () => {
    try {
      const next = await leakedCredentialsAPI.getAll({ ...params, offset: result.data.length });
      setResult((r) => ({ ...next, data: [...r.data, ...next.data.filter((c) => !r.data.some((x) => x.id === c.id))] }));
    } catch (err) {
      setResult((r) => ({ ...r, error: err.message }));
    }
  });

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const list = result?.data || [];
  const total = result?.meta?.total ?? 0;
  const filtered = Object.values(filters).some(Boolean);
  const select = 'input-base py-2.5 w-full sm:w-auto';
  const add = <button type="button" onClick={() => setForm({})} className={`btn ${about ? 'btn-secondary px-3 py-2 text-sm' : 'btn-primary px-4 py-2.5'} flex items-center gap-x-1.5`}><Plus className="w-4 h-4" />{t('leaks.add')}</button>;
  return (
    <section aria-label={t('leaks.title')} className={about ? 'space-y-3 border-t border-gray-200 dark:border-slate-700 pt-4' : 'space-y-4'}>
      {about ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-gray-900 dark:text-slate-100 flex items-center gap-x-1.5"><KeyRound className="w-4 h-4" />{t('leaks.title')}</h4>{add}
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-56">
            <Search className="absolute start-3 top-3 text-gray-500 dark:text-slate-400 w-5 h-5" />
            <input type="search" value={filters.q} onChange={set('q')} placeholder={t('leaks.searchPlaceholder')} aria-label={t('leaks.searchPlaceholder')} className="input-base w-full ps-10 py-2.5" />
          </div>
          <select value={filters.kind} onChange={set('kind')} aria-label={t('leaks.fields.kind')} className={select}>
            <option value="">{t('leaks.anyKind')}</option>
            {LEAK_KINDS.map((k) => <option key={k} value={k}>{t(`leaks.kinds.${k}`)}</option>)}
          </select>
          <select value={filters.reused} onChange={set('reused')} aria-label={t('leaks.reuse')} className={select}>
            <option value="">{t('leaks.anyReuse')}</option><option value="true">{t('leaks.onlyReused')}</option>
          </select>
          <select value={filters.owner} onChange={set('owner')} aria-label={t('onlineAccounts.owner')} className={select}>
            <option value="">{t('onlineAccounts.anyOwner')}</option><option value="unknown">{t('onlineAccounts.ownerFilter.unknown')}</option>
          </select>
          {add}
        </div>
      )}
      {result?.error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{t('leaks.errorLoad', { message: result.error })}</p>}
      {!about && result && <p className="text-sm text-gray-600 dark:text-slate-400" role="status">{t('leaks.count', { count: total })}</p>}
      {!result && <p className="text-sm text-gray-600 dark:text-slate-400">{t('common.loading')}</p>}
      {result && !result.error && list.length === 0 && <p className="text-sm text-gray-600 dark:text-slate-400">{t(filtered ? 'leaks.noMatches' : 'leaks.empty')}</p>}
      {list.length > 0 && (
        <ul className={`grid grid-cols-1 md:grid-cols-2 gap-3 ${about ? '' : 'xl:grid-cols-3'}`}>
          {list.map((c) => <LeakCard key={c.id} credential={c} showOwner={!about} onEdit={(credential) => setForm({ credential })} onChanged={accountsChanged} />)}
        </ul>
      )}
      {list.length > 0 && list.length < total && (
        <div className="text-center"><button type="button" onClick={more} disabled={loadingMore} className="btn btn-secondary px-4 py-2">{t('common.loadMoreRemaining', { count: total - list.length })}</button></div>
      )}
      {form && <LeakForm credential={form.credential} preset={preset} projectId={projectId} onSaved={accountsChanged} onClose={() => setForm(null)} />}
    </section>
  );
};

export default LeakList;
