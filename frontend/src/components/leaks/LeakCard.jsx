// One leaked credential. The password isn't in the list the server sent:
// Show asks for it, and the server logs who did.
import { useEffect, useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Edit2, Eye, EyeOff, Trash2, User, UserRoundX } from 'lucide-react';
import { leakedCredentialsAPI } from '../../utils/api';
import PlatformIcon from '../accounts/PlatformIcon';
import { platformName } from '../../utils/platforms';
import { ownerName } from '../../utils/onlineAccounts';
import { leakFound, leakOrigin, leakTitle, SHOWN_FOR_MS } from '../../utils/leakedCredentials';

const chip = 'text-xs px-2 py-0.5 rounded-sm';
const quiet = 'bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-slate-300';
const amber = 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300';

const Secret = ({ credential }) => {
  const { t } = useTranslation();
  const [shown, setShown] = useState(null);
  const [error, setError] = useState(null);
  const [busy, start] = useTransition();
  useEffect(() => {
    if (shown === null) return undefined;
    const timer = setTimeout(() => setShown(null), SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  const show = () => start(async () => {
    setError(null);
    try {
      const { secret } = await leakedCredentialsAPI.reveal(credential.id);
      setShown(secret);
    } catch (err) {
      setError(err.message);
    }
  });
  return (
    <div className="mt-2 text-sm">
      <div className="flex items-center gap-2 min-w-0">
        <code dir="ltr" data-testid="secret" className="font-mono text-gray-900 dark:text-slate-100 break-all select-all whitespace-pre-wrap min-w-0">{shown ?? '••••••••'}</code>
        {credential.can_reveal && (
          <button type="button" disabled={busy} onClick={() => (shown === null ? show() : setShown(null))}
            aria-label={t(shown === null ? 'leaks.showNamed' : 'leaks.hideNamed', { name: leakTitle(credential) })}
            className="shrink-0 inline-flex items-center gap-x-1 px-2 py-1 rounded-md text-gray-700 hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-slate-700 disabled:opacity-60">
            {shown === null ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}{t(shown === null ? 'leaks.show' : 'leaks.hide')}
          </button>
        )}
      </div>
      {!credential.can_reveal && <p className="text-xs text-gray-600 dark:text-slate-400">{t('leaks.whoMayShow')}</p>}
      {error && <p className="text-xs text-red-600 dark:text-red-400" role="alert">{error}</p>}
    </div>
  );
};

const LeakCard = ({ credential: c, showOwner = true, onEdit, onChanged }) => {
  const { t } = useTranslation();
  const name = leakTitle(c);
  const remove = () => {
    if (!window.confirm(t('leaks.confirmDelete', { name }))) return;
    leakedCredentialsAPI.remove(c.id).then(onChanged).catch((err) => window.alert(t('leaks.errorDelete', { message: err.message })));
  };
  const Owner = c.person_id ? User : c.business_id ? Building2 : UserRoundX;
  const button = 'p-1.5 rounded-md';
  const [origin, found] = [leakOrigin(c), leakFound(c)];
  return (
    <li className="group bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg p-4 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 font-semibold text-gray-900 dark:text-slate-100 break-words"><bdi>{name}</bdi></p>
        <span className="flex shrink-0 reveal-on-hover transition-opacity">
          <button type="button" onClick={() => onEdit(c)} title={t('common.edit')} aria-label={t('onlineAccounts.editNamed', { name })} className={`${button} text-gray-600 hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-slate-700`}><Edit2 className="w-4 h-4" /></button>
          <button type="button" onClick={remove} title={t('common.delete')} aria-label={t('onlineAccounts.deleteNamed', { name })} className={`${button} text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/30`}><Trash2 className="w-4 h-4" /></button>
        </span>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-1.5">
        <span className={`${chip} ${quiet}`}>{t(`leaks.kinds.${c.kind}`)}{c.hash_type && <bdi> ({c.hash_type})</bdi>}</span>
        {c.same_secret_logins > 1 && <span className={`${chip} ${amber}`}>{t(c.kind === 'hash' ? 'leaks.sameHash' : 'leaks.samePassword', { count: c.same_secret_logins })}</span>}
        {c.common && <span className={`${chip} ${quiet}`}>{t('leaks.common')}</span>}
        {c.verification && <span className={`${chip} ${quiet}`}>{t(`linkDetails.verifications.${c.verification}`)}</span>}
      </p>
      {c.kind !== 'none' && <Secret key={c.updated_at} credential={c} />}
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm text-gray-700 dark:text-slate-300">
        {[['service', c.login ? c.service : null], ['leak', origin], ['found', found]].filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-gray-600 dark:text-slate-400">{t(`leaks.${k}`)}</dt><dd className="break-words min-w-0"><bdi>{v}</bdi></dd></div>
        ))}
      </dl>
      {c.notes && <p className="mt-2 text-sm text-gray-700 dark:text-slate-300 whitespace-pre-wrap break-words" dir="auto">{c.notes}</p>}
      {c.account_id && <p className="mt-2 text-sm text-gray-600 dark:text-slate-400 flex items-center gap-x-1.5 min-w-0"><PlatformIcon platform={c.account_platform} className="w-4 h-4 shrink-0" /><bdi className="truncate">{platformName(c.account_platform)}{c.account_username && `: ${c.account_username}`}</bdi></p>}
      {showOwner && (
        <p className="mt-2 text-sm text-gray-600 dark:text-slate-400 flex items-center gap-x-1.5 min-w-0">
          <Owner className="w-4 h-4 shrink-0" /><bdi className="truncate">{ownerName(c) || t('onlineAccounts.ownerUnknown')}</bdi>
        </p>
      )}
    </li>
  );
};

export default LeakCard;
