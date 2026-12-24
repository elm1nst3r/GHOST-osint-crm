// Sorting for the people table (discussion #140).
import i18n from 'i18next';
import { connectionCount } from './connectionView';
import { formatPersonName } from './personName';

const VALUE = {
  id: (p) => p.id,
  name: (p) => formatPersonName(p),
  category: (p) => p.category,
  status: (p) => p.status,
  case: (p) => p.case_name,
  connections: (p) => connectionCount(p),
  created: (p) => (p.created_at ? new Date(p.created_at).getTime() : null),
};

/** Clicking a heading: ascending, descending, then unsorted again. */
export const nextSort = (sort, key) => {
  if (sort?.key !== key) return { key, dir: 'asc' };
  return sort.dir === 'asc' ? { key, dir: 'desc' } : null;
};

/** A sorted copy. `labels` overrides how a column reads its value, so
 *  translated columns sort by what is on screen. Empty values come last in
 *  both directions; ties go by id, so the order is always the same. */
export const sortPeople = (people, sort, labels = {}) => {
  if (!sort) return people;
  const valueOf = labels[sort.key] || VALUE[sort.key];
  const text = new Intl.Collator(i18n.resolvedLanguage || 'en', { numeric: true, sensitivity: 'base' });
  const sign = sort.dir === 'desc' ? -1 : 1;
  const isEmpty = (v) => v === null || v === undefined || v === '';
  return people
    .map((person) => ({ person, value: valueOf(person) }))
    .sort((a, b) => {
      if (isEmpty(a.value) || isEmpty(b.value)) {
        return isEmpty(a.value) - isEmpty(b.value) || a.person.id - b.person.id;
      }
      const order = typeof a.value === 'number' ? a.value - b.value : text.compare(a.value, b.value);
      return sign * order || a.person.id - b.person.id;
    })
    .map(({ person }) => person);
};
