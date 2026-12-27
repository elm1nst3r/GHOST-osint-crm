// Who an account or a leaked login belongs to: a person, a business, or
// nobody yet. Renders two cells of the form's grid.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { peopleAPI, businessAPI } from '../../utils/api';
import { formatPersonName } from '../../utils/personName';

// currentName: the stored owner's name, selectable while the list loads.
const OwnerFields = ({ id, projectId, owner, ownerId, currentName = '', onChange }) => {
  const { t } = useTranslation();
  const [people, setPeople] = useState([]);
  const [businesses, setBusinesses] = useState([]);
  useEffect(() => {
    if (!projectId) return;
    peopleAPI.getAll({ project_id: projectId, limit: 10000 }).then((r) => setPeople(r?.data ?? r)).catch(() => {});
    businessAPI.getAll({ project_id: projectId }).then(setBusinesses).catch(() => {});
  }, [projectId]);
  const label = 'block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1';
  const known = owner === 'person' ? people.map((p) => [p.id, formatPersonName(p, `#${p.id}`)]) : businesses.map((b) => [b.id, b.name]);
  const owners = ownerId && !known.some(([v]) => String(v) === String(ownerId)) ? [[ownerId, currentName || `#${ownerId}`], ...known] : known;
  return (
    <>
      <div>
        <label className={label} htmlFor={`${id}-owner`}>{t('onlineAccounts.owner')}</label>
        <select id={`${id}-owner`} value={owner} onChange={(e) => onChange(e.target.value, '')} className="input-base w-full">
          <option value="">{t('onlineAccounts.ownerUnknown')}</option>
          <option value="person">{t('onlineAccounts.ownerPerson')}</option>
          <option value="business">{t('onlineAccounts.ownerBusiness')}</option>
        </select>
      </div>
      {owner && (
        <div>
          <label className={label} htmlFor={`${id}-owner-id`}>{t(owner === 'person' ? 'onlineAccounts.ownerPerson' : 'onlineAccounts.ownerBusiness')}</label>
          <select id={`${id}-owner-id`} value={ownerId} onChange={(e) => onChange(owner, e.target.value)} className="input-base w-full">
            <option value="">{t('common.selectPlaceholder')}</option>
            {owners.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
          </select>
        </div>
      )}
    </>
  );
};

export default OwnerFields;
