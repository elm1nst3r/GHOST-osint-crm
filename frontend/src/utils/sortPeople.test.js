import { sortPeople, nextSort } from './sortPeople';
import { entryId, matchesEntryId } from './entryId';
import { findSameNamed, parseTradeNames } from './businessNames';

const people = [
  { id: 12, first_name: 'bilbo', last_name: 'Baggins', status: 'Closed', created_at: '2026-03-01T10:00:00Z', connections: [] },
  { id: 3, first_name: 'Arwen', status: 'Open', case_name: 'Case 10', created_at: '2026-05-01T10:00:00Z', connections: [{ person_id: 12 }] },
  { id: 7, first_name: 'Celeborn', status: 'On Hold', case_name: 'Case 9', created_at: '2026-01-01T10:00:00Z', connections: [{ person_id: 3 }, { person_id: 12 }] },
];
const ids = (key, dir, labels) => sortPeople(people, { key, dir }, labels).map((p) => p.id);

describe('sortPeople (discussion #140)', () => {
  it('keeps the loaded order when nothing is sorted', () => expect(sortPeople(people, null)).toBe(people));
  it('sorts names without regard to case, both ways', () => {
    expect(ids('name', 'asc')).toEqual([3, 12, 7]);
    expect(ids('name', 'desc')).toEqual([7, 12, 3]);
  });
  it('sorts ids, connections and dates as numbers', () => {
    expect(ids('id', 'asc')).toEqual([3, 7, 12]);
    expect(ids('connections', 'desc')).toEqual([7, 3, 12]);
    expect(ids('created', 'asc')).toEqual([7, 12, 3]);
  });
  it('puts empty values last in both directions, and 9 before 10', () => {
    expect(ids('case', 'asc')).toEqual([7, 3, 12]);
    expect(ids('case', 'desc')).toEqual([3, 7, 12]);
  });
  it('sorts by the label on screen when one is given', () => {
    const label = { Open: 'z', Closed: 'a', 'On Hold': 'm' };
    expect(ids('status', 'asc', { status: (p) => label[p.status] })).toEqual([12, 7, 3]);
  });
  it('does not change the list it was given', () => {
    ids('id', 'asc');
    expect(people.map((p) => p.id)).toEqual([12, 3, 7]);
  });
  it('goes ascending, descending, unsorted', () => {
    const asc = nextSort(null, 'name');
    const desc = nextSort(asc, 'name');
    expect([asc.dir, desc.dir, nextSort(desc, 'name')]).toEqual(['asc', 'desc', null]);
    expect(nextSort(desc, 'id')).toEqual({ key: 'id', dir: 'asc' });
  });
});

describe('entry ids', () => {
  it('pads to four digits and grows past them', () => {
    expect(entryId('person', 42)).toBe('PER-0042');
    expect(entryId('business', 12345)).toBe('BUS-12345');
  });
  it('is found however it is typed, but not as a bare number or another type', () => {
    for (const text of ['PER-0042', 'per-42', ' per 42 ', 'PER42']) expect(matchesEntryId('person', 42, text)).toBe(true);
    for (const text of ['42', 'BUS-0042', 'PER-4', 'PER-0420', '']) expect(matchesEntryId('person', 42, text)).toBe(false);
  });
});

describe('business names', () => {
  const businesses = [
    { id: 1, name: 'Acme Holdings, LLC', trade_names: ["Joe's Pizza"] },
    { id: 2, name: 'Компания Ромашка' },
    { id: 3, name: 'Inc' },
  ];
  const found = (names, own) => findSameNamed(names, businesses, own).map((b) => b.id);
  it('splits typed trade names', () => {
    expect(parseTradeNames(' A, B & Co ; C;; C')).toEqual(['A, B & Co', 'C']);
    expect(parseTradeNames('')).toEqual([]);
  });
  it('matches names and trade names, ignoring case, punctuation and legal form', () => {
    expect(found(['acme holdings'])).toEqual([1]);
    expect(found(['JOES PIZZA Inc.'])).toEqual([1]);
    expect(found(['компания ромашка'])).toEqual([2]);
  });
  it('ignores the business itself, empty names and partial matches', () => {
    expect(found(['Acme Holdings LLC'], 1)).toEqual([]);
    expect(found(['', '  '])).toEqual([]);
    expect(found(['Acme'])).toEqual([]);
  });
});
