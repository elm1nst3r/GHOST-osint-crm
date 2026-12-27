// Admin switch for leaked credentials (Settings → Security). Off by default;
// off closes the API as well.
import { useEffect, useState, useTransition } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { leakedCredentialsAPI } from '../../../utils/api';
import { useModules } from '../../../contexts/ModulesContext';
import { ErrorNote } from './Dialog';

const LeaksSection = () => {
  const { t } = useTranslation();
  const { setLeaksOn } = useModules();
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, start] = useTransition();
  useEffect(() => { leakedCredentialsAPI.getSettings().then(setState).catch((err) => setError(err.message)); }, []);
  const change = (enabled) => start(async () => {
    setError('');
    setSaved(false);
    try {
      await leakedCredentialsAPI.setEnabled(enabled);
    } catch (err) {
      setError(err.message);
      return;
    }
    setState((s) => ({ ...s, enabled }));
    setLeaksOn(enabled);
    setSaved(true);
  });
  if (!state) return <ErrorNote>{error}</ErrorNote>;
  const text = 'text-sm text-gray-600 dark:text-slate-400';
  return (
    <div className="space-y-3 max-w-2xl">
      <p className={text}>{t('leaks.settings.description')}</p>
      <p className="text-sm rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-100 p-3">{t('leaks.settings.law')}</p>
      {state.key_problem && (
        <div className={`${text} space-y-2`}>
          <p><Trans i18nKey={`leaks.settings.key_${state.key_problem}`} components={{ code: <code className="font-mono text-gray-900 dark:text-slate-100" /> }} /></p>
          <pre dir="ltr" className="font-mono text-xs p-2 rounded-sm bg-gray-100 dark:bg-slate-900 text-gray-900 dark:text-slate-100 overflow-x-auto">{'echo "SECRETS_KEY=$(openssl rand -hex 32)" >> .env\ndocker compose up -d backend'}</pre>
        </div>
      )}
      <label className="flex items-center gap-3 text-sm font-medium text-gray-900 dark:text-slate-100">
        <input type="checkbox" checked={state.enabled} disabled={saving || (Boolean(state.key_problem) && !state.enabled)} onChange={(e) => change(e.target.checked)} className="h-4 w-4 rounded-sm border-gray-300 text-blue-600 focus:ring-blue-500" />
        {t('leaks.settings.enable')}
      </label>
      {!state.enabled && state.stored > 0 && <p className={text}>{t('leaks.settings.stored', { count: state.stored })}</p>}
      {saved && <p role="status" className="text-sm text-green-700 dark:text-green-400 flex items-center gap-1"><Check className="w-4 h-4" />{t('settings.geocoding.saved')}</p>}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
};

export default LeaksSection;
