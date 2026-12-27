// Everything known about one online account.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Edit2, User, X } from 'lucide-react';
import { onlineAccountsAPI } from '../../utils/api';
import { useUI } from '../../contexts/UIContext';
import { useOpenEntity } from '../graph/useOpenEntity';
import PlatformIcon from './PlatformIcon';
import { platformName } from '../../utils/platforms';
import { formatDate } from '../../utils/format';
import { ACCOUNT_DATES, accountName, ownerName } from '../../utils/onlineAccounts';
import { LinkDetails } from '../links/LinkDetails';
import ShowInGraphButton from '../ShowInGraphButton';
import { AccountChips, ProfileLink } from './AccountCard';
import LeakList from '../leaks/LeakList';
import { useModules } from '../../contexts/ModulesContext';

const shown = (date) => (date?.length === 10 ? formatDate(date) : date);

const AccountDetailModal = ({ account: initial, onClose }) => {
  const { t } = useTranslation();
  const { setEditingOnlineAccount } = useUI();
  const openEntity = useOpenEntity();
  const { leaksOn } = useModules();
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    let cancelled = false;
    onlineAccountsAPI.getById(initial.id).then((a) => { if (!cancelled) setLoaded(a); }).catch(() => {});
    return () => { cancelled = true; };
  }, [initial.id]);
  const account = loaded?.id === initial.id ? loaded : initial;
  const owner = ownerName(account);
  const openOwner = () => { onClose(); openEntity(account.person_id ? 'person' : 'business', account.person_id || account.business_id); };
  const OwnerIcon = account.person_id ? User : Building2;
  const rows = [
    ['display_name', account.display_name], ['platform_user_id', account.platform_user_id],
    ['linked_email', account.linked_email], ['linked_phone', account.linked_phone],
    ...ACCOUNT_DATES.map((k) => [k, shown(account[k])]),
  ].filter(([, v]) => v);
  const heading = 'text-sm font-semibold text-gray-900 dark:text-slate-100 mb-1';
  const icon = 'p-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700';
  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-2 md:p-4">
      <div role="dialog" aria-modal="true" aria-label={accountName(account)} className="bg-white dark:bg-slate-800 rounded-lg shadow-2xl border border-gray-200 dark:border-slate-700 w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="p-4 md:p-5 border-b border-gray-200 dark:border-slate-700 flex justify-between items-start gap-3">
          <div className="flex items-start gap-x-3 min-w-0">
            <PlatformIcon platform={account.platform} className="w-6 h-6 mt-0.5 shrink-0 text-gray-700 dark:text-slate-300" />
            <div className="min-w-0 space-y-1.5">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white break-words"><bdi>{accountName(account)}</bdi></h2>
              <AccountChips account={account} />
            </div>
          </div>
          <div className="flex gap-x-2 shrink-0">
            <ShowInGraphButton type="online_account" id={account.id} />
            <button type="button" onClick={() => { onClose(); setEditingOnlineAccount(account); }} title={t('common.edit')} aria-label={t('common.edit')} className={`${icon} text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600`}><Edit2 className="w-5 h-5" /></button>
            <button type="button" onClick={onClose} aria-label={t('common.close')} className={`${icon} text-gray-600 dark:text-gray-400 hover:bg-red-600 hover:text-white dark:hover:bg-red-600`}><X className="w-5 h-5" /></button>
          </div>
        </div>
        <div className="overflow-y-auto p-4 md:p-5 space-y-4 text-sm text-gray-700 dark:text-slate-300">
          {account.url && <div className="flex"><ProfileLink url={account.url} /></div>}
          <div>
            <h3 className={heading}>{t('onlineAccounts.owner')}</h3>
            {owner
              ? <button type="button" onClick={openOwner} className="text-accent-ink hover:underline flex items-center gap-x-1.5"><OwnerIcon className="w-4 h-4" /><bdi>{owner}</bdi></button>
              : <p>{t('onlineAccounts.ownerUnknown')}</p>}
          </div>
          {rows.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-gray-600 dark:text-slate-400">{t(`onlineAccounts.fields.${k}`)}</dt><dd className="break-all"><bdi>{v}</bdi></dd></div>)}
            </dl>
          )}
          {account.previous_usernames?.length > 0 && (
            <div>
              <h3 className={heading}>{t('onlineAccounts.previousUsernames')}</h3>
              <ul>{account.previous_usernames.map((p, i) => <li key={i}><bdi>{p.username}</bdi>{p.until && <span className="text-gray-600 dark:text-slate-400"> · {t('linkDetails.until', { to: shown(p.until) })}</span>}</li>)}</ul>
            </div>
          )}
          {account.evidence?.length > 0 && <div><h3 className={heading}>{t('linkDetails.evidence')}</h3><LinkDetails link={{ evidence: account.evidence }} /></div>}
          {account.notes && <div><h3 className={heading}>{t('onlineAccounts.notes')}</h3><p className="whitespace-pre-wrap break-words" dir="auto">{account.notes}</p></div>}
          {leaksOn && account.project_id && (
            <LeakList projectId={account.project_id} about={{ account_id: account.id }}
              preset={{ account_id: account.id, person_id: account.person_id, business_id: account.business_id, login: account.username, service: platformName(account.platform) }} />
          )}
        </div>
      </div>
    </div>
  );
};

export default AccountDetailModal;
