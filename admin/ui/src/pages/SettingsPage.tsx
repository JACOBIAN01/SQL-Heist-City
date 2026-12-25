import { useEffect, useState } from 'react';
import {
  TASK_KINDS,
  type ChallengeSettings,
  type RewardTierEntry,
  type TaskKind,
} from '@heist/shared';
import {
  useChallengeSettings,
  useRewardMap,
  useSaveChallengeSettings,
  useSaveRewardMap,
} from '../api/config';
import { useMe } from '../auth/useMe';
import { ErrorMessage } from '../components/ErrorMessage';
import { CheatCard } from './CheatCard';
import { GoogleSignInCard } from './GoogleSignInCard';
import { NameRulesCard } from './NameRulesCard';
import { REWARD_LABELS } from './rewardLabels';
import { SectionCard } from './SectionCard';
import { StudentAgeCard } from './StudentAgeCard';

type NumericKey = Exclude<keyof ChallengeSettings, 'hintCostMode' | 'taskKinds'>;

const FIELDS: { key: NumericKey; label: string; unit: string }[] = [
  { key: 'lockoutSec', label: 'Lockout after a wrong answer', unit: 's' },
  { key: 'ttlSec', label: 'Challenge expires after', unit: 's' },
  { key: 'runCooldownMs', label: 'Min gap between "Run" presses', unit: 'ms' },
  { key: 'submitCooldownMs', label: 'Min gap between "Submit" presses', unit: 'ms' },
  { key: 'requestCooldownMs', label: 'Min gap between new challenges', unit: 'ms' },
  {
    key: 'freeHintSteps',
    label: 'Free hint steps (0 none, 1 nudge, 2 nudge and card)',
    unit: 'steps',
  },
  { key: 'sampleRows', label: 'Sample rows shown per table', unit: 'rows' },
  { key: 'exampleRows', label: 'Worked example: rows per table at first', unit: 'rows' },
  { key: 'exampleTries', label: 'Worked example: small tries before full size', unit: 'tries' },
  { key: 'exampleShownRows', label: 'Worked example: rows shown', unit: 'rows' },
];

type Group = 'gameplay' | 'students' | 'security';

/** The school's choices in three groups (Phase 50.5) instead of one long page of eight cards. */
const GROUPS: readonly { id: Group; label: string; note: string }[] = [
  {
    id: 'gameplay',
    label: 'Gameplay',
    note: "How questions are asked and rewarded, the modes a class can pick, and the crew's story.",
  },
  {
    id: 'students',
    label: 'Students',
    note: 'What students may call themselves, the youngest age allowed, and how long data is kept.',
  },
  {
    id: 'security',
    label: 'Sign-in and security',
    note: 'How students sign in, and the code that unlocks testing shortcuts.',
  },
];

export function SettingsPage() {
  const isAdmin = useMe().data?.role === 'admin';
  const [group, setGroup] = useState<Group>('gameplay');
  const current = GROUPS.find((g) => g.id === group) ?? GROUPS[0];
  return (
    <div className="stack">
      <div className="row" style={{ alignItems: 'center' }}>
        <div className="segmented large" role="tablist" aria-label="Settings groups">
          {GROUPS.map((g) => (
            <button
              key={g.id}
              role="tab"
              aria-selected={group === g.id}
              onClick={() => setGroup(g.id)}
            >
              {g.label}
            </button>
          ))}
        </div>
        <p className="muted">{current?.note}</p>
      </div>
      {!isAdmin && <p className="muted">Only admins can change these values.</p>}
      {group === 'gameplay' && (
        <>
          <div className="grid-2">
            <ChallengeSettingsCard editable={isAdmin} />
            <RewardMapCard editable={isAdmin} />
          </div>
          <SectionCard
            name="modes"
            title="Game modes"
            note="The modes a class can pick: each names the heist settings it changes (round length, locks, overtime…), how many banks are open, and whether the room plays a heist or SQL duels. Keep a mode called classic."
            editable={isAdmin}
          />
          <SectionCard
            name="story"
            title="Story"
            note="The crew's story: a fixer and a chain of three steps for each bank, the scenes that play when a chain starts and ends, the short lines the fixers say, and the line shown above each question. See docs/story.md."
            editable={isAdmin}
          />
        </>
      )}
      {group === 'students' && (
        <>
          <NameRulesCard editable={isAdmin} />
          <SectionCard
            name="privacy"
            title="Privacy"
            note="The youngest age allowed to play (asked once; the birth year is not kept) and how long data is kept before it is deleted: unused student accounts, archived classes, open briefs. 0 keeps for ever. See docs/privacy.md."
            editable={isAdmin}
          />
          {isAdmin && <StudentAgeCard />}
        </>
      )}
      {group === 'security' &&
        (isAdmin ? (
          <>
            <GoogleSignInCard />
            <CheatCard editable />
          </>
        ) : (
          <p className="muted">Only admins see these.</p>
        ))}
    </div>
  );
}

function ChallengeSettingsCard({ editable }: { editable: boolean }) {
  const settings = useChallengeSettings();
  const save = useSaveChallengeSettings();
  const [form, setForm] = useState<ChallengeSettings | null>(null);
  useEffect(() => {
    if (settings.data) setForm(settings.data.current);
  }, [settings.data]);

  if (!form || !settings.data) return <ErrorMessage error={settings.error} />;
  const defaults = settings.data.defaults;
  return (
    <div className="card stack">
      <h2>Challenge rules</h2>
      {FIELDS.map((f) => (
        <label key={f.key}>
          {f.label} ({f.unit})
          <input
            type="number"
            min={0}
            disabled={!editable}
            value={form[f.key]}
            onChange={(e) => setForm({ ...form, [f.key]: Number(e.target.value) })}
          />
          {form[f.key] !== defaults[f.key] && (
            <span className="muted">default {defaults[f.key]}</span>
          )}
        </label>
      ))}
      <label>
        How hint costs are charged
        <select
          disabled={!editable}
          value={form.hintCostMode}
          onChange={(e) =>
            setForm({ ...form, hintCostMode: e.target.value as ChallengeSettings['hintCostMode'] })
          }
        >
          <option value="fraction">Fraction of carried cash (0.05 = 5%)</option>
          <option value="absolute">Fixed amount</option>
        </select>
        {form.hintCostMode !== defaults.hintCostMode && (
          <span className="muted">default {defaults.hintCostMode}</span>
        )}
      </label>
      <TaskKindsTable
        editable={editable}
        value={form.taskKinds}
        onChange={(taskKinds) => setForm({ ...form, taskKinds })}
      />
      <ErrorMessage error={save.error} />
      {editable && (
        <div className="row">
          <button onClick={() => setForm(defaults)}>Reset to defaults</button>
          <span className="spacer" />
          {save.isSuccess && <span className="notice">Saved ✓</span>}
          <button className="primary" disabled={save.isPending} onClick={() => save.mutate(form)}>
            Save rules
          </button>
        </div>
      )}
    </div>
  );
}

function RewardMapCard({ editable }: { editable: boolean }) {
  const rewards = useRewardMap();
  const save = useSaveRewardMap();
  const [rows, setRows] = useState<RewardTierEntry[] | null>(null);
  useEffect(() => {
    if (rewards.data) setRows(rewards.data);
  }, [rewards.data]);

  if (!rows) return <ErrorMessage error={rewards.error} />;
  const setTier = (key: string, field: 'min' | 'max', value: number) =>
    setRows(rows.map((r) => (r.key === key ? { ...r, [field]: value } : r)));

  return (
    <div className="card stack">
      <h2>Question tier per reward</h2>
      <p className="muted">
        Which question difficulty (1 easy – 5 expert) a player must solve to earn each reward.
      </p>
      <table>
        <thead>
          <tr>
            <th>Reward</th>
            <th>Min tier</th>
            <th>Max tier</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>
                {REWARD_LABELS[r.key] ?? r.key}{' '}
                {!r.isDefault && <span className="badge warn">custom</span>}
              </td>
              {(['min', 'max'] as const).map((field) => (
                <td key={field}>
                  <select
                    aria-label={`${r.key} ${field}`}
                    disabled={!editable}
                    value={r[field]}
                    onChange={(e) => setTier(r.key, field, Number(e.target.value))}
                  >
                    {[1, 2, 3, 4, 5].map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        Vault locks use the bank&apos;s tier: lock k asks tier min(5, bank tier + k − 1).
      </p>
      <ErrorMessage error={save.error} />
      {editable && (
        <div className="row">
          <span className="spacer" />
          {save.isSuccess && <span className="notice">Saved ✓</span>}
          <button
            className="primary"
            disabled={save.isPending}
            onClick={() => save.mutate(rows.map(({ key, min, max }) => ({ key, min, max })))}
          >
            Save tiers
          </button>
        </div>
      )}
    </div>
  );
}

/** Which kinds of task each reward family may ask; `*` is every family not listed. */
function TaskKindsTable({
  editable,
  value,
  onChange,
}: {
  editable: boolean;
  value: ChallengeSettings['taskKinds'];
  onChange: (next: ChallengeSettings['taskKinds']) => void;
}) {
  const toggle = (family: string, kind: TaskKind) => {
    const now = new Set(value[family] ?? []);
    if (now.has(kind)) now.delete(kind);
    else now.add(kind);
    // A family needs at least one kind.
    if (now.size > 0) onChange({ ...value, [family]: TASK_KINDS.filter((k) => now.has(k)) });
  };
  return (
    <fieldset>
      <legend>Kinds of task per reward (* = any other reward)</legend>
      <p className="hint">
        <code>code</code> is a Python program. It is off by default, so open play asks SQL only; a
        class still gets the Python questions its teacher releases.
      </p>
      <table className="table">
        <thead>
          <tr>
            <th>Reward</th>
            {TASK_KINDS.map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Object.keys(value).map((family) => (
            <tr key={family}>
              <td>
                <code>{family}</code>
              </td>
              {TASK_KINDS.map((k) => (
                <td key={k}>
                  <input
                    type="checkbox"
                    aria-label={`${family}: ${k}`}
                    disabled={!editable}
                    checked={value[family]?.includes(k) ?? false}
                    onChange={() => toggle(family, k)}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </fieldset>
  );
}
