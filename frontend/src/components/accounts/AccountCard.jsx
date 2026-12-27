// One online account in a list: the Online Accounts section and a person's or
// business's Accounts tab.
import { useTranslation } from 'react-i18next';
import { Building2, ExternalLink, Edit2, Trash2, User, UserRoundX } from 'lucide-react';
import { onlineAccountsAPI } from '../../utils/api';
import { useUI } from '../../contexts/UIContext';
import { useData } from '../../contexts/DataContext';
import { platformName } from '../../utils/platforms';
import PlatformIcon from './PlatformIcon';
import { isWebUrl } from '../../utils/linkDetails';
import { accountName, accountTitle, ownerName } from '../../utils/onlineAccounts';

const STATUS_TONE = {
  active: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  private: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  suspended: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  deleted: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
};
const chip = 'text-xs px-2 py-0.5 rounded-sm';
const quiet = 'bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-slate-300';

export function AccountChips({ account }) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className={`${chip} bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300`}>{platformName(account.platform)}</span>
      {account.status !== 'unknown' && <span className={`${chip} ${STATUS_TONE[account.status] || quiet}`}>{t(`onlineAccounts.statuses.${account.status}`)}</span>}
      {account.verification && <span className={`${chip} ${quiet}`}>{t(`linkDetails.verifications.${account.verification}`)}</span>}
      {account.confidence != null && <span className={`${chip} ${quiet} tabular-nums`}>{t('linkDetails.sure', { value: account.confidence })}</span>}
    </span>
  );
}

// Opening a profile tells the platform someone looked, so the link says so.
export function ProfileLink({ url, children, className = '' }) {
  const { t } = useTranslation();
  if (!isWebUrl(url)) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" title={t('onlineAccounts.openProfileTitle')} className={`text-accent-ink hover:underline inline-flex items-center gap-x-1 min-w-0 ${className}`}>
      <span className="truncate" dir="ltr">{children || url}</span><ExternalLink className="w-3.5 h-3.5 shrink-0" />
    </a>
  );
}

export function AccountCard({ account, showOwner = true }) {
  const { t } = useTranslation();
  const { setSelectedOnlineAccountForDetail, setEditingOnlineAccount } = useUI();
  const { accountsChanged } = useData();
  const remove = () => {
    if (!window.confirm(t('onlineAccounts.confirmDelete', { name: accountTitle(account) }))) return;
    onlineAccountsAPI.remove(account.id).then(accountsChanged)
      .catch((err) => window.alert(t('onlineAccounts.errorDelete', { message: err.message })));
  };
  const Owner = account.person_id ? User : account.business_id ? Building2 : UserRoundX;
  const button = 'p-1.5 rounded-md';
  return (
    <li className="group bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg p-4 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={() => setSelectedOnlineAccountForDetail(account)} className="min-w-0 flex items-center gap-x-2 text-start font-semibold text-gray-900 dark:text-slate-100 hover:underline">
          <PlatformIcon platform={account.platform} className="w-5 h-5 shrink-0" /><bdi className="block truncate">{accountName(account)}</bdi>
        </button>
        <span className="flex shrink-0 reveal-on-hover transition-opacity">
          <button type="button" onClick={() => setEditingOnlineAccount(account)} title={t('common.edit')} aria-label={t('onlineAccounts.editNamed', { name: accountTitle(account) })} className={`${button} text-gray-600 hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-slate-700`}><Edit2 className="w-4 h-4" /></button>
          <button type="button" onClick={remove} title={t('common.delete')} aria-label={t('onlineAccounts.deleteNamed', { name: accountTitle(account) })} className={`${button} text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/30`}><Trash2 className="w-4 h-4" /></button>
        </span>
      </div>
      <div className="mt-1"><AccountChips account={account} /></div>
      {account.username && account.display_name && <p className="mt-2 text-sm text-gray-700 dark:text-slate-300 truncate"><bdi>{account.display_name}</bdi></p>}
      <p className="mt-2 text-sm flex"><ProfileLink url={account.url} /></p>
      {showOwner && (
        <p className="mt-2 text-sm text-gray-600 dark:text-slate-400 flex items-center gap-x-1.5 min-w-0">
          <Owner className="w-4 h-4 shrink-0" /><bdi className="truncate">{ownerName(account) || t('onlineAccounts.ownerUnknown')}</bdi>
        </p>
      )}
    </li>
  );
}
