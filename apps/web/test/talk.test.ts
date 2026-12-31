import { describe, expect, it } from 'vitest';
import { NAMES, REPLIES, TALK } from '../src/talk/talk.js';

const PROFILES = ['bold', 'cautious', 'steady'];

describe('talk texts', () => {
  it('are keyed by the bot profiles of the engine', () => {
    for (const texts of [TALK, REPLIES, NAMES]) expect(Object.keys(texts).sort()).toEqual(PROFILES);
  });
});
