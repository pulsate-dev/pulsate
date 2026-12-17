import { describe, expect, it } from 'vitest';

import {
  CreateListRequestSchema,
  TimelineFilterQuerySchema,
} from './timeline.ts';

describe('TimelineFilterQuerySchema', () => {
  it.each([
    ['true', true],
    ['false', false],
    [undefined, false],
  ])('reads %s as %s', (value, expected) => {
    const parsed = TimelineFilterQuerySchema.parse({
      has_attachment: value,
      no_nsfw: value,
    });

    expect(parsed.has_attachment).toBe(expected);
    expect(parsed.no_nsfw).toBe(expected);
  });

  it('rejects a value which is not a boolean', () => {
    expect(
      TimelineFilterQuerySchema.safeParse({ no_nsfw: 'maybe' }).success,
    ).toBe(false);
  });
});

describe('CreateListRequestSchema', () => {
  it('rejects a string in place of a boolean', () => {
    expect(
      CreateListRequestSchema.safeParse({ title: 'list', public: 'false' })
        .success,
    ).toBe(false);
  });
});
