// Adding and renaming an online account, in a real browser.
import { render } from 'vitest-browser-react';
import { afterEach, expect, test, vi } from 'vitest';
import '../../index.css';
import '../../i18n';
import AccountForm from './AccountForm';

const api = vi.hoisted(() => ({ create: vi.fn(async () => ({})), update: vi.fn(async () => ({})), found: [] }));
vi.mock('../../contexts/DataContext', () => ({ useData: () => ({ accountsChanged: () => {} }) }));
vi.mock('../../contexts/ProjectContext', () => ({ useProject: () => ({ activeProjectId: 1 }) }));
vi.mock('../../utils/api', () => ({
  casesAPI: { getAll: async () => [] }, businessAPI: { getAll: async () => [] },
  peopleAPI: { getAll: async () => ({ data: [{ id: 7, first_name: 'Ada', last_name: 'Example' }] }) },
  onlineAccountsAPI: { getAll: async () => ({ data: api.found }), create: api.create, update: api.update },
}));
afterEach(() => { vi.clearAllMocks(); api.found = []; });

test('a pasted link is enough, and the owner it was opened for is kept', async () => {
  const onClose = vi.fn();
  const screen = await render(<AccountForm preset={{ person_id: 7, project_id: 3 }} onClose={onClose} />);
  await screen.getByRole('textbox', { name: 'Profile link' }).fill('https://twitter.com/ada?s=20');
  await expect.element(screen.getByRole('textbox', { name: 'Username' })).toHaveValue('ada');
  await screen.getByRole('button', { name: 'Save' }).click();
  await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ project_id: 3, person_id: 7, platform: 'x', username: 'ada', url: 'https://x.com/ada' }));
});

test('an account that is already stored is saved again only when asked twice', async () => {
  api.found = [{ id: 9, person_id: 7, first_name: 'Ada', last_name: 'Example' }];
  const screen = await render(<AccountForm onClose={() => {}} />);
  await screen.getByRole('textbox', { name: 'Profile link' }).fill('x.com/ada');
  await screen.getByRole('button', { name: 'Save' }).click();
  await expect.element(screen.getByText(/already stored. Owner: Ada Example/)).toBeVisible();
  expect(api.create).not.toHaveBeenCalled();
  await screen.getByRole('button', { name: 'Save anyway' }).click();
  await vi.waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
});

test('a renamed account keeps its old username unless unticked', async () => {
  const account = { id: 4, project_id: 1, platform: 'x', username: 'ada', url: 'https://x.com/ada', status: 'active', previous_usernames: [] };
  const screen = await render(<AccountForm account={account} onClose={() => {}} />);
  await screen.getByRole('textbox', { name: 'Username' }).fill('ada2');
  await expect.element(screen.getByRole('checkbox', { name: 'Keep ada as an earlier username' })).toBeChecked();
  await screen.getByRole('button', { name: 'Save' }).click();
  await vi.waitFor(() => expect(api.update).toHaveBeenCalled());
  expect(api.update.mock.calls[0][1].previous_usernames).toEqual([expect.objectContaining({ username: 'ada' })]);
});
