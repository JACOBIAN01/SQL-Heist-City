import type { BloomLevel, QuestionTemplateInput, RcsbeDimension } from '@heist/shared';

/**
 * Editor form state. Nested generator specs are edited as JSON text, so the
 * draft keeps them as strings until save.
 */
export interface Draft {
  slug: string;
  title: string;
  tier: number;
  rcsbe: RcsbeDimension;
  bloom: BloomLevel;
  /** Empty uses the default for the tier. */
  marks: string;
  topics: string;
  enabled: boolean;
  story_md: string;
  schema_sql: string;
  reference_sql: string;
  /** What the task asks, as JSON (see the question-type reference); `{"kind":"write"}` for a query. */
  task: string;
  /** Story themes (renamed tables, columns, words), as a JSON list; `[]` for none. */
  themes: string;
  data_gen: string;
  params: string;
  order_matters: boolean;
  allow_empty: boolean;
  compare_names: boolean;
  compare_case: boolean;
  hints: { text: string; cost: number }[];
}

export const STARTER_TEMPLATE: QuestionTemplateInput = {
  slug: 'new-question',
  tier: 1,
  topic: ['select'],
  title: 'New question',
  rcsbe: 'S',
  bloom: 'apply',
  story_md: 'List the names of accounts with a balance above **{min_balance}**.',
  schema_sql: 'CREATE TABLE accounts (id INTEGER PRIMARY KEY, owner TEXT, balance INTEGER);',
  data_gen: {
    accounts: {
      rows: [20, 40],
      columns: {
        id: { kind: 'serial' },
        owner: { kind: 'pick', from: 'first_names' },
        balance: { kind: 'int', min: 0, max: 10000, step: 50 },
      },
    },
  },
  params: { min_balance: { kind: 'int', min: 2000, max: 6000, step: 500 } },
  reference_sql: 'SELECT owner FROM accounts WHERE balance > {min_balance};',
  hints: [{ text: 'Filter rows with WHERE.', cost: 0.05 }],
  enabled: false,
};

export function toDraft(t: QuestionTemplateInput): Draft {
  return {
    slug: t.slug,
    title: t.title,
    tier: t.tier,
    rcsbe: t.rcsbe,
    bloom: t.bloom,
    marks: t.marks === undefined ? '' : String(t.marks),
    topics: t.topic.join(', '),
    enabled: t.enabled ?? true,
    story_md: t.story_md,
    schema_sql: t.schema_sql ?? '',
    reference_sql: t.reference_sql ?? '',
    task: JSON.stringify(t.task ?? { kind: 'write' }, null, 2),
    themes: JSON.stringify(t.themes ?? [], null, 2),
    data_gen: JSON.stringify(t.data_gen ?? {}, null, 2),
    params: JSON.stringify(t.params ?? {}, null, 2),
    order_matters: t.order_matters ?? false,
    allow_empty: t.allow_empty ?? false,
    compare_names: t.compare?.names ?? false,
    compare_case: t.compare?.case ?? true,
    hints: (t.hints ?? []).map((h) => ({ text: h.text, cost: h.cost })),
  };
}

export type DraftResult =
  { ok: true; template: QuestionTemplateInput } | { ok: false; errors: string[] };

/** Builds the API payload; JSON syntax errors are reported per field. */
export function fromDraft(d: Draft): DraftResult {
  const errors: string[] = [];
  const parseJson = (field: string, text: string): unknown => {
    try {
      return JSON.parse(text);
    } catch (err) {
      errors.push(`${field}: invalid JSON (${(err as Error).message})`);
      return undefined;
    }
  };
  const dataGen = parseJson('data_gen', d.data_gen);
  const params = parseJson('params', d.params);
  const task = parseJson('task', d.task);
  const themes = parseJson('themes', d.themes);
  if (errors.length) return { ok: false, errors };
  // A coding question has no tables: what was typed for them stays in the draft (in case the
  // kind is switched back) but is not saved.
  const code = (task as { kind?: unknown } | null)?.kind === 'code';
  return {
    ok: true,
    template: {
      slug: d.slug.trim(),
      title: d.title.trim(),
      tier: d.tier,
      rcsbe: d.rcsbe,
      bloom: d.bloom,
      ...(d.marks.trim() === '' ? {} : { marks: Number(d.marks) }),
      topic: d.topics
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      enabled: d.enabled,
      story_md: d.story_md,
      schema_sql: code ? '' : d.schema_sql,
      reference_sql: code ? '' : d.reference_sql,
      task: task as QuestionTemplateInput['task'],
      themes: themes as QuestionTemplateInput['themes'],
      data_gen: (code ? {} : dataGen) as QuestionTemplateInput['data_gen'],
      params: params as QuestionTemplateInput['params'],
      order_matters: d.order_matters,
      allow_empty: d.allow_empty,
      compare: { names: d.compare_names, case: d.compare_case },
      hints: d.hints.filter((h) => h.text.trim() !== ''),
    },
  };
}
