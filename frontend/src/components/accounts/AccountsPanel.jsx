// A person's or business's online accounts, in their dialog and edit form.
// Saved at once, apart from the form around it.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightLeft, Plus } from 'lucide-react';
import { onlineAccountsAPI } from '../../utils/api';
import { useUI } from '../../contexts/UIContext';
import { useData } from '../../contexts/DataContext';
import { AccountCard } from './AccountCard';
import MoveEntriesDialog from './MoveEntriesDialog';
import UsernamePatterns from './UsernamePatterns';
import LeakList from '../leaks/LeakList';
import { useModules } from '../../contexts/ModulesContext';

// owner: { person_id | business_id, project_id }. onMoved: offers moving the
// person's OSINT entries over, and is called when that happened. patterns:
// their username habits, suggestions and leaked logins, in the dialogs (not
// the forms).
const AccountsPanel = ({ owner, onMoved = null, patterns = false }) => {
  const { t } = useTranslation();
  const { setShowAddOnlineAccountForm } = useUI();
  const { accountsVersion } = useData();
  const { leaksOn } = useModules();
  const [state, setState] = useState(null);
  const [movable, setMovable] = useState([]);
  const [moving, setMoving] = useState(false);
  const { person_id: personId, business_id: businessId } = owner;
  const offersMove = Boolean(onMoved && personId);

  useEffect(() => {
    let cancelled = false;
    onlineAccountsAPI.getAll({ ...(personId ? { person_id: personId } : { business_id: businessId }), limit: 1000 })
      .then((r) => { if (!cancelled) setState({ accounts: r.data }); })
      .catch((err) => { if (!cancelled) setState({ accounts: [], error: err.message }); });
    if (offersMove) onlineAccountsAPI.movable({ person_id: personId }).then((list) => { if (!cancelled) setMovable(list); }).catch(() => {});
    return () => { cancelled = true; };
  }, [personId, businessId, offersMove, accountsVersion]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setShowAddOnlineAccountForm(owner)} className="btn btn-primary px-3 py-2 text-sm flex items-center gap-x-1.5"><Plus className="w-4 h-4" />{t('onlineAccounts.add')}</button>
        {movable.length > 0 && (
          <button type="button" onClick={() => setMoving(true)} className="btn btn-secondary px-3 py-2 text-sm flex items-center gap-x-1.5">
            <ArrowRightLeft className="w-4 h-4" />{t('onlineAccounts.move.fromOsint', { count: movable.length })}
          </button>
        )}
      </div>
      {state?.error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{t('onlineAccounts.errorLoad', { message: state.error })}</p>}
      {state && !state.error && state.accounts.length === 0 && <p className="text-sm text-gray-600 dark:text-slate-400">{t('onlineAccounts.noneHere')}</p>}
      {state?.accounts.length > 0 && <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">{state.accounts.map((a) => <AccountCard key={a.id} account={a} showOwner={false} />)}</ul>}
      {patterns && <UsernamePatterns key={personId || `b${businessId}`} owner={owner} accounts={state?.accounts || []} />}
      {patterns && leaksOn && <LeakList projectId={owner.project_id} about={personId ? { person_id: personId } : { business_id: businessId }} />}
      {moving && <MoveEntriesDialog entries={movable} onMoved={onMoved} onClose={() => setMoving(false)} />}
    </div>
  );
};

export default AccountsPanel;
