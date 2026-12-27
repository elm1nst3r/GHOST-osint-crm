// Under someone's accounts: how they choose usernames, who they may belong
// with, and usernames to try by hand. Worked out by the server from stored
// data (routes/usernames.js); nothing is looked up.
import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { ExternalLink, Lightbulb, Plus } from 'lucide-react';
import { usernamesAPI } from '../../utils/api';
import { useUI } from '../../contexts/UIContext';
import { useData } from '../../contexts/DataContext';
import PlatformIcon from './PlatformIcon';
import { platformName } from '../../utils/platforms';
import { habitText, placesToTry } from '../../utils/usernameLinks';
import SuggestionsDialog from './SuggestionsDialog';

const chip = 'text-xs px-2 py-0.5 rounded-sm bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-slate-300';

const UsernamePatterns = ({ owner, accounts }) => {
  const { t } = useTranslation();
  const { accountsVersion } = useData();
  const { setShowAddOnlineAccountForm } = useUI();
  const [patterns, setPatterns] = useState(null);
  const [suggested, setSuggested] = useState({ total: 0, dismissed: 0 });
  const [reviewing, setReviewing] = useState(false);
  const [picked, setPicked] = useState('');
  const { person_id: personId, business_id: businessId, project_id: projectId } = owner;

  useEffect(() => {
    let cancelled = false;
    const who = personId ? { person_id: personId } : { business_id: businessId };
    usernamesAPI.get(who).then((r) => { if (!cancelled) setPatterns(r); }).catch(() => {});
    if (projectId) usernamesAPI.suggestions({ ...who, project_id: projectId, limit: 1 }).then((r) => { if (!cancelled) setSuggested(r.meta); }).catch(() => {});
    return () => { cancelled = true; };
  }, [personId, businessId, projectId, accountsVersion]);

  if (!patterns) return null;
  const { groups, try: tries } = patterns;
  const username = tries.includes(picked) ? picked : tries[0];
  const places = username ? placesToTry(username, accounts) : [];
  const heading = 'text-sm font-semibold text-gray-900 dark:text-slate-100';
  return (
    <div className="space-y-4 border-t border-gray-200 dark:border-slate-700 pt-4">
      {suggested.total > 0 && (
        <button type="button" onClick={() => setReviewing(true)} className="btn btn-secondary px-3 py-2 text-sm flex items-center gap-x-1.5">
          <Lightbulb className="w-4 h-4" />{t('usernames.suggestionsCount', { count: suggested.total })}
        </button>
      )}
      {groups.length > 0 && (
        <div>
          <h4 className={`${heading} mb-2`}>{t('usernames.title')}</h4>
          <ul className="space-y-3">
            {groups.map((g) => (
              <li key={g.stem} className="text-sm text-gray-700 dark:text-slate-300">
                <p>
                  <Trans i18nKey={g.platforms.length ? 'usernames.usedOn' : 'usernames.usedIn'} count={g.platforms.length} values={{ stem: g.stem, platforms: g.platforms.map(platformName).join(', ') }} components={{ b: <bdi className="font-semibold" /> }} />
                  {g.meaning && <span className="text-gray-600 dark:text-slate-400"> ({t(`usernames.meaning.${g.meaning}`)})</span>}
                </p>
                {g.habits.length > 0 && <p className="mt-1 flex flex-wrap gap-1.5">{g.habits.map((h) => <span key={`${h.code}${h.value || ''}`} className={chip}>{habitText(t, h)}</span>)}</p>}
                <p className="mt-1 text-xs text-gray-600 dark:text-slate-400 break-words">
                  {g.uses.map((u, i) => (
                    <span key={i}>{i > 0 && ' · '}<bdi>{u.username}</bdi>{u.platform === 'email' && ` (${t('usernames.email')})`}{u.earlier && ` (${t('usernames.earlier')})`}</span>
                  ))}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {tries.length > 0 && (
        <details className="rounded-lg border border-gray-200 dark:border-slate-700 p-3">
          <summary className={`${heading} cursor-pointer`}>{t('usernames.try')}</summary>
          <p className="mt-2 text-xs text-gray-600 dark:text-slate-400">{t('usernames.tryHint')}</p>
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={t('usernames.tryName')}>
            {tries.map((v) => (
              <button key={v} type="button" aria-pressed={v === username} onClick={() => setPicked(v)} dir="ltr"
                className={`text-sm px-2.5 py-1 rounded-md border ${v === username
                  ? 'border-blue-500 bg-blue-50 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200'
                  : 'border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700'}`}>{v}</button>
            ))}
          </div>
          {places.length === 0 && <p className="mt-3 text-sm text-gray-600 dark:text-slate-400">{t('usernames.nothingToOpen')}</p>}
          <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
            {places.map((p) => (
              <li key={p.platform} className="flex items-center justify-between gap-2 text-sm">
                <a href={p.url} target="_blank" rel="noopener noreferrer" aria-label={t('usernames.openOn', { username, platform: p.name })} className="text-accent-ink hover:underline inline-flex items-center gap-x-1.5"><PlatformIcon platform={p.platform} className="w-4 h-4 shrink-0" />{p.name}<ExternalLink className="w-3.5 h-3.5" /></a>
                <button type="button" onClick={() => setShowAddOnlineAccountForm({ ...owner, platform: p.platform, username, url: p.url })} title={t('usernames.addFound')} aria-label={`${t('usernames.addFound')}: ${p.name}`}
                  className="p-1.5 rounded-md text-gray-600 hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-slate-700"><Plus className="w-4 h-4" /></button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {reviewing && <SuggestionsDialog projectId={projectId} about={personId ? { person_id: personId } : { business_id: businessId }} onClose={() => setReviewing(false)} />}
    </div>
  );
};

export default UsernamePatterns;
