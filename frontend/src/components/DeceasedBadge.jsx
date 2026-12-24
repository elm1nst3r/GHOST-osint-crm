import { useTranslation } from 'react-i18next';
import { formatDay } from '../utils/format';

// Next to a person's name, wherever the name leads a card, row or dialog.
const DeceasedBadge = ({ person }) => {
  const { t } = useTranslation();
  if (!person.deceased) return null;
  return (
    <span
      title={person.date_of_death ? t('deceased.diedOn', { date: formatDay(person.date_of_death) }) : undefined}
      className="inline-block align-middle ms-2 px-2 py-0.5 text-xs font-medium rounded-full bg-slate-200 text-slate-700 dark:bg-slate-600 dark:text-slate-100"
    >
      {t('deceased.badge')}
    </span>
  );
};

export default DeceasedBadge;
