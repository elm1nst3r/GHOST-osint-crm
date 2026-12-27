// The Online Accounts section: every account in the project, with or without
// a known owner. Filtered by the server, 60 at a time.
import { memo, useEffect, useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightLeft, AtSign, KeyRound, Lightbulb, Plus, Search } from 'lucide-react';
import { onlineAccountsAPI, usernamesAPI } from '../../utils/api';
import { useUI } from '../../contexts/UIContext';
import { useData } from '../../contexts/DataContext';
import { useProject } from '../../contexts/ProjectContext';
import { platformName } from '../../utils/platforms';
import { ACCOUNT_STATUSES } from '../../utils/onlineAccounts';
import { AccountCard } from './AccountCard';
import MoveEntriesDialog from './MoveEntriesDialog';
import SuggestionsDialog from './SuggestionsDialog';
import LeakList from '../leaks/LeakList';
import { useModules } from '../../contexts/ModulesContext';

const PAGE = 60;
const EMPTY = { q: '', platform: '', status: '', owner: '' };

const AccountsPage = () => {
  const { t } = useTranslation();
  const { activeProjectId } = useProject();
  const { setShowAddOnlineAccountForm } = useUI();
  const { accountsVersion } = useData();
  const { leaksOn } = useModules();
  const [tab, setTab] = useState('accounts');
  const leaks = leaksOn && tab === 'leaks';
  const [filters, setFilters] = useState(EMPTY);
  const [result, setResult] = useState(null); // { data, meta, error }
  const [movable, setMovable] = useState([]);
  const [moving, setMoving] = useState(false);
  const [suggested, setSuggested] = useState({ total: 0, dismissed: 0 });
  const [reviewing, setReviewing] = useState(false);
  const [loadingMore, startLoading] = useTransition();

  const params = { ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), project_id: activeProjectId, limit: PAGE };
  const query = JSON.stringify(params);
  useEffect(() => {
    let cancelled = false;
    const handle = setTimeout(() => {
      onlineAccountsAPI.getAll(JSON.parse(query))
        .then((r) => { if (!cancelled) setResult(r); })
        .catch((err) => { if (!cancelled) setResult((r) => ({ data: [], meta: { total: 0 }, ...r, error: err.message })); });
    }, 200);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [query, accountsVersion]);
  useEffect(() => {
    let cancelled = false;
    onlineAccountsAPI.movable({ project_id: activeProjectId }).then((list) => { if (!cancelled) setMovable(list); }).catch(() => {});
    usernamesAPI.suggestions({ project_id: activeProjectId, limit: 1 }).then((r) => { if (!cancelled) setSuggested(r.meta); }).catch(() => {});
    return () => { cancelled = true; };
  }, [activeProjectId, accountsVersion]);

  const more = () => startLoading(async () => {
    try {
      const next = await onlineAccountsAPI.getAll({ ...params, offset: result.data.length });
      setResult((r) => ({ ...next, data: [...r.data, ...next.data.filter((a) => !r.data.some((b) => b.id === a.id))] }));
    } catch (err) {
      setResult((r) => ({ ...r, error: err.message }));
    }
  });

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const filtered = Object.values(filters).some(Boolean);
  const accounts = result?.data || [];
  const total = result?.meta?.total ?? 0;
  const select = 'input-base py-2.5 w-full sm:w-auto';
  return (
    <div className="p-0 md:p-6">
      <div className="flex flex-wrap justify-between items-start gap-3 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">{t('onlineAccounts.title')}</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{t('onlineAccounts.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
        {suggested.total + suggested.dismissed > 0 && (
          <button type="button" onClick={() => setReviewing(true)} className="btn btn-secondary px-4 py-2.5 flex items-center gap-x-2">
            <Lightbulb className="w-5 h-5" />{t('usernames.suggestionsCount', { count: suggested.total })}
          </button>
        )}
        {!leaks && (
          <button type="button" onClick={() => setShowAddOnlineAccountForm(true)} className="btn btn-primary px-4 py-2.5 flex items-center gap-x-2">
            <Plus className="w-5 h-5" />{t('onlineAccounts.add')}
          </button>
        )}
        </div>
      </div>

      {leaksOn && (
        <div role="group" aria-label={t('leaks.view')} className="mb-4 inline-flex rounded-lg border border-gray-300 dark:border-slate-600 overflow-hidden">
          {[['accounts', t('leaks.viewAccounts'), AtSign], ['leaks', t('leaks.title'), KeyRound]].map(([key, text, Icon]) => (
            <button key={key} type="button" aria-pressed={(leaks ? 'leaks' : 'accounts') === key} onClick={() => setTab(key)}
              className={`px-3 py-2 text-sm flex items-center gap-x-1.5 ${(leaks ? 'leaks' : 'accounts') === key ? 'bg-blue-50 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200 font-medium' : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700'}`}>
              <Icon className="w-4 h-4" />{text}
            </button>
          ))}
        </div>
      )}
      {leaks && <LeakList key={activeProjectId} projectId={activeProjectId} />}
      {!leaks && <>

      {movable.length > 0 && (
        <div className="mb-4 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 px-4 py-3 flex flex-wrap items-center gap-3 text-sm text-gray-800 dark:text-slate-200">
          <span className="flex-1 min-w-56">{t('onlineAccounts.move.found', { count: movable.length })}</span>
          <button type="button" onClick={() => setMoving(true)} className="btn btn-secondary px-3 py-1.5 flex items-center gap-x-1.5"><ArrowRightLeft className="w-4 h-4" />{t('onlineAccounts.move.review')}</button>
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-56">
          <Search className="absolute start-3 top-3 text-gray-500 dark:text-slate-400 w-5 h-5" />
          <input type="search" value={filters.q} onChange={set('q')} placeholder={t('onlineAccounts.searchPlaceholder')} aria-label={t('onlineAccounts.searchPlaceholder')} className="input-base w-full ps-10 py-2.5" />
        </div>
        <select value={filters.platform} onChange={set('platform')} aria-label={t('onlineAccounts.platform')} className={select}>
          <option value="">{t('onlineAccounts.allPlatforms')}</option>
          {(result?.meta?.platforms || []).map((p) => <option key={p.platform} value={p.platform}>{platformName(p.platform)} ({p.count})</option>)}
        </select>
        <select value={filters.status} onChange={set('status')} aria-label={t('onlineAccounts.status')} className={select}>
          <option value="">{t('onlineAccounts.allStatuses')}</option>
          {ACCOUNT_STATUSES.map((s) => <option key={s} value={s}>{t(`onlineAccounts.statuses.${s}`)}</option>)}
        </select>
        <select value={filters.owner} onChange={set('owner')} aria-label={t('onlineAccounts.owner')} className={select}>
          <option value="">{t('onlineAccounts.anyOwner')}</option>
          {['person', 'business', 'unknown'].map((o) => <option key={o} value={o}>{t(`onlineAccounts.ownerFilter.${o}`)}</option>)}
        </select>
      </div>

      {result?.error && <p className="mb-4 text-sm text-red-600 dark:text-red-400" role="alert">{t('onlineAccounts.errorLoad', { message: result.error })}</p>}
      {result && <p className="mb-3 text-sm text-gray-600 dark:text-slate-400" role="status">{t('onlineAccounts.count', { count: total })}</p>}
      {!result ? <p className="text-sm text-gray-600 dark:text-slate-400">{t('common.loading')}</p>
        : accounts.length === 0 ? (
          <div className="text-center py-12 px-4 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg">
            <AtSign className="w-12 h-12 text-gray-400 mx-auto mb-3" />
            <p className="text-gray-600 dark:text-slate-400">{t(filtered ? 'onlineAccounts.noMatches' : 'onlineAccounts.empty')}</p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {accounts.map((a) => <AccountCard key={a.id} account={a} />)}
          </ul>
        )}
      {accounts.length > 0 && accounts.length < total && (
        <div className="text-center py-6">
          <button type="button" onClick={more} disabled={loadingMore} className="btn btn-secondary px-4 py-2">{t('common.loadMoreRemaining', { count: total - accounts.length })}</button>
        </div>
      )}
      </>}
      {reviewing && <SuggestionsDialog projectId={activeProjectId} onClose={() => setReviewing(false)} />}
      {moving && <MoveEntriesDialog entries={movable} showPerson onClose={() => setMoving(false)} />}
    </div>
  );
};

export default memo(AccountsPage);
