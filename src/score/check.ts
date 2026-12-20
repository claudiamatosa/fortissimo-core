/** Small checks for values read from a file that anyone could have made. Each throws when the value is not as expected. */

/** The longest text that is kept. */
const LONGEST_TEXT = 500;

export function check(isRight: boolean, what: string): asserts isRight {
  if (!isRight) throw new Error(`Unexpected ${what}`);
}

export function record(value: unknown) {
  check(typeof value === 'object' && value !== null && !Array.isArray(value), 'value in place of an object');
  return value as Record<string, unknown>;
}

export function list<T>(value: unknown, most: number, read: (item: unknown) => T): T[] {
  check(Array.isArray(value) && value.length <= most, 'list');
  return value.map(read);
}

export function number(value: unknown, least: number, most: number) {
  check(typeof value === 'number' && value >= least && value <= most, 'number');
  return value;
}

export function whole(value: unknown, least: number, most: number) {
  check(Number.isInteger(value), 'number');
  return number(value, least, most);
}

export function text(value: unknown) {
  check(typeof value === 'string', 'text');
  return value.slice(0, LONGEST_TEXT);
}

export function oneOf<T>(choices: readonly T[], value: unknown) {
  check(choices.includes(value as T), 'choice');
  return value as T;
}
