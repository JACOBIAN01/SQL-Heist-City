import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeApi, renderWithProviders } from '../testing/render';
import { StudentAgeCard } from './StudentAgeCard';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(sure: boolean) {
  const ana = { id: 7, displayName: 'Ana', email: 'ana@school.test', ageStatus: 'too_young' };
  const ben = { id: 8, displayName: 'Ben', email: 'ben@school.test', ageStatus: 'ok' };
  const calls = fakeApi({
    'GET /players': (_body, url) => ({
      body: { players: url.searchParams.get('q') === 'school' ? [ana, ben] : [] },
    }),
    'POST /players/7/age/reset': () => {
      ana.ageStatus = 'unknown';
      return { body: { player: ana } };
    },
  });
  vi.stubGlobal(
    'confirm',
    vi.fn(() => sure),
  );
  renderWithProviders(<StudentAgeCard />);
  return { calls, user: userEvent.setup() };
}

const resets = (calls: { method: string }[]) => calls.filter((c) => c.method === 'POST');

describe('StudentAgeCard', () => {
  it('finds students and resets only one who was refused, after a confirmation', async () => {
    const { calls, user } = setup(true);
    expect(calls).toEqual([]); // no list of students until someone looks for one
    await user.type(screen.getByLabelText('Student name or email'), 'school');
    await user.click(screen.getByRole('button', { name: 'Find' }));
    const button = await screen.findByRole('button', {
      name: 'Reset age answer of ana@school.test',
    });
    expect(screen.queryByRole('button', { name: /ben@school.test/ })).toBeNull();
    await user.click(button);
    expect((await screen.findByRole('status')).textContent).toContain('Ana will be asked');
    expect(await screen.findByText('not asked yet')).toBeTruthy();
    expect(resets(calls)).toHaveLength(1);
  });

  it('changes nothing when the admin does not confirm, and says when nobody matches', async () => {
    const { calls, user } = setup(false);
    const box = screen.getByLabelText('Student name or email');
    await user.type(box, 'school');
    await user.click(screen.getByRole('button', { name: 'Find' }));
    await user.click(await screen.findByRole('button', { name: /ana@school.test/ }));
    expect(resets(calls)).toEqual([]);
    await user.clear(box);
    await user.type(box, 'nobody');
    await user.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText('No student matches.')).toBeTruthy();
  });
});
