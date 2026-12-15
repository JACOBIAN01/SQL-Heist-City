import type { QuestionTemplate } from '@heist/shared';
import { GameContent, type ContentData } from './GameContent';

/** Content for tests: these questions (ids from 1, in order), and any stored settings. */
export function testContent(
  templates: readonly QuestionTemplate[] = [],
  rest: Omit<ContentData, 'questions'> = {},
): GameContent {
  return new GameContent({
    questions: templates.map((template, i) => ({
      id: i + 1,
      slug: template.slug,
      version: 1,
      enabled: template.enabled,
      template,
      updatedAt: '',
    })),
    ...rest,
  });
}
