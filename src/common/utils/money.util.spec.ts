import { roundClpCash } from './money.util';

describe('roundClpCash', () => {
  it.each([
    [0, 0],
    [301.5, 301],
    [301.59, 301],
    [301.6, 302],
    [12896.7, 12897],
    [1005 * 0.3, 301],
    [42.6 - Number.EPSILON * 32, 43],
  ])('rounds %s to %s with the cash rule', (amount, expected) => {
    expect(roundClpCash(amount)).toBe(expected);
  });
});
