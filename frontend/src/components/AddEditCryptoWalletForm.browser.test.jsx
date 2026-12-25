// Filling in the wallet network from the address, in a real browser.
import { render } from 'vitest-browser-react';
import { afterEach, expect, test, vi } from 'vitest';
import '../index.css';
import '../i18n';
import { CRYPTO_WALLET_NETWORKS } from '../utils/constants';
import AddEditCryptoWalletForm from './AddEditCryptoWalletForm';

vi.mock('../contexts/DataContext', () => ({ useData: () => ({ fetchCryptoWallets: () => {} }) }));
vi.mock('../contexts/ProjectContext', () => ({ useProject: () => ({ activeProjectId: 1 }) }));
vi.mock('../utils/useModelOptions', () => ({ useModelOptions: (type, fallback) => fallback }));
vi.mock('../utils/api', () => ({ casesAPI: { getAll: async () => [] }, cryptoWalletsAPI: {} }));
afterEach(() => vi.clearAllMocks());

const NANO = `nano_3${'t'.repeat(59)}`;

test('one possible network is filled in; a pick by hand stays, with a hint', async () => {
  const screen = await render(<AddEditCryptoWalletForm onClose={() => {}} />);
  const address = screen.getByRole('textbox', { name: /address/i });
  const network = screen.getByRole('combobox', { name: /network/i });
  await address.fill(NANO);
  await expect.element(network).toHaveValue('nano');
  await address.fill(`0x${'a'.repeat(40)}`);
  await expect.element(network).toHaveValue('');
  await expect.element(screen.getByText(/Ethereum, BNB Smart Chain, Polygon/)).toBeVisible();
  await network.selectOptions('other');
  await address.fill(NANO);
  await expect.element(network).toHaveValue('other');
  await screen.getByRole('button', { name: 'Use Nano' }).click();
  await expect.element(network).toHaveValue('nano');
  await expect.element(screen.getByText(/looks like/)).not.toBeInTheDocument();
  expect(CRYPTO_WALLET_NETWORKS.length).toBe(15);
});

test('an existing wallet keeps its network', async () => {
  const screen = await render(<AddEditCryptoWalletForm wallet={{ id: 1, address: NANO, network: 'other' }} onClose={() => {}} />);
  await expect.element(screen.getByRole('combobox', { name: /network/i })).toHaveValue('other');
  await expect.element(screen.getByRole('button', { name: 'Use Nano' })).toBeVisible();
});
