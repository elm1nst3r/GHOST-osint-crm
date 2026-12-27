// OSINT entries that name an account on a known platform, to turn into online
// accounts. Shows the list first; nothing moves until it's confirmed.
import { useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { onlineAccountsAPI } from '../../utils/api';
import { useData } from '../../contexts/DataContext';
import PlatformIcon from './PlatformIcon';
import { platformName } from '../../utils/platforms';
import { accountName, ownerName } from '../../utils/onlineAccounts';

const MAX = 1000; // per request

const MoveEntriesDialog = ({ entries, showPerson = false, onMoved = null, onClose }) => {
  const { t } = useTranslation();
  const { accountsChanged, fetchPeople } = useData();
  const [skipped, setSkipped] = useState(() => new Set());
  const [error, setError] = useState(null);
  const [saving, startSaving] = useTransition();
  const picked = entries.filter((_, i) => !skipped.has(i));
  const toggle = (i) => setSkipped((s) => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n; });

  const move = () => startSaving(async () => {
    setError(null);
    const list = picked.map(({ person_id, type, value }) => ({ person_id, type, value }));
    try {
      for (let i = 0; i < list.length; i += MAX) await onlineAccountsAPI.move(list.slice(i, i + MAX));
    } catch (err) {
      setError(err.message);
      return;
    }
    fetchPeople(0);
    accountsChanged();
    onMoved?.();
    onClose();
  });

  return createPortal(
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-60 p-2 md:p-4">
      <div role="dialog" aria-modal="true" aria-label={t('onlineAccounts.move.title')} className="bg-white dark:bg-slate-800 rounded-lg shadow-2xl border border-gray-200 dark:border-slate-700 w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="p-4 border-b border-gray-200 dark:border-slate-700 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-100">{t('onlineAccounts.move.title')}</h2>
            <p className="text-sm text-gray-600 dark:text-slate-400 mt-1">{t('onlineAccounts.move.explain')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:text-slate-400 dark:hover:bg-slate-700"><X className="w-5 h-5" /></button>
        </div>
        <ul className="flex-1 min-h-0 overflow-y-auto p-4 space-y-1">
          {entries.map((e, i) => (
            <li key={i}>
              <label className="flex items-start gap-x-3 p-2 rounded-md cursor-pointer hover:bg-gray-50 dark:hover:bg-slate-700/60">
                <input type="checkbox" className="mt-1" checked={!skipped.has(i)} onChange={() => toggle(i)} />
                <span className="min-w-0 text-sm">
                  <span className="block text-gray-900 dark:text-slate-100"><PlatformIcon platform={e.platform} className="w-4 h-4 inline-block align-text-bottom me-1.5" /><bdi>{platformName(e.platform)}: {accountName(e)}</bdi>{showPerson && <bdi className="text-gray-600 dark:text-slate-400"> · {ownerName(e)}</bdi>}</span>
                  <span className="block text-xs text-gray-600 dark:text-slate-400 break-all">{e.type}: <bdi>{e.value}</bdi></span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="p-4 border-t border-gray-200 dark:border-slate-700 flex flex-wrap items-center justify-end gap-3">
          {error && <p className="text-sm text-red-600 dark:text-red-400 me-auto" role="alert">{t('onlineAccounts.move.error', { message: error })}</p>}
          <button type="button" onClick={onClose} className="btn btn-ghost px-4 py-2">{t('common.cancel')}</button>
          <button type="button" onClick={move} disabled={saving || !picked.length} className="btn btn-primary px-4 py-2 disabled:opacity-60">{saving ? t('common.saving') : t('onlineAccounts.move.confirm', { count: picked.length })}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default MoveEntriesDialog;
