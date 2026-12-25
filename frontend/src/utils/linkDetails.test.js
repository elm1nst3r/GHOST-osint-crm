import { describe, expect, test } from 'vitest';
import { hasLinkDetails, linkDraft, linkDraftProblem, linkPayload, pickLinkDetails } from './linkDetails';

const full = {
  confidence: 0, verification: 'confirmed', valid_from: '1998', valid_to: '2011-03',
  evidence: [{ source: 'Court file', url: 'https://example.org/1', date: '2011', note: 'Decree', contradicts: false }],
};

describe('link details', () => {
  test('to the form and back unchanged, 0 included', () => {
    expect(linkPayload(linkDraft(full))).toEqual(full);
    expect(linkDraftProblem(linkDraft(full))).toBeNull();
  });

  test('nothing filled in clears everything; blank evidence rows go', () => {
    const draft = { ...linkDraft({}), evidence: [{ source: ' ' }, { url: 'https://example.org' }] };
    expect(linkPayload(draft)).toMatchObject({ confidence: null, verification: null, valid_from: null, valid_to: null });
    expect(linkPayload(draft).evidence).toEqual([{ source: 'https://example.org', url: 'https://example.org', date: null, note: null, contradicts: false }]);
  });

  test('what is set', () => {
    expect(hasLinkDetails({ type: 'friend', evidence: [] })).toBe(false);
    expect(hasLinkDetails({ confidence: 0 })).toBe(true);
    expect(pickLinkDetails({ confidence: null, valid_from: '1998', evidence: [] })).toEqual({ valid_from: '1998' });
  });

  test('problems', () => {
    const with_ = (d) => linkDraftProblem({ ...linkDraft({}), ...d });
    expect(with_({ confidence: '101' })).toBe('confidence');
    expect(with_({ confidence: '1.5' })).toBe('confidence');
    expect(with_({ valid_from: 'May 2011' })).toBe('date');
    expect(with_({ evidence: [{ source: 'x', url: 'javascript:alert(1)' }] })).toBe('url');
    expect(with_({ evidence: [{ note: 'only a note' }] })).toBe('source');
    expect(with_({ evidence: [{}] })).toBeNull();
  });
});
