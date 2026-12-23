import { resolveLanguage } from './resolve-language';

describe('resolveLanguage', () => {
  it.each([
    ['hi', 'hi'],
    ['mr-IN', 'mr'],
    ['en-US', 'en'],
    ['ta', 'en'],
    [undefined, 'en'],
  ])('%s -> %s', (input, expected) => expect(resolveLanguage(input)).toBe(expected));
});
