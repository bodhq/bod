// Fail at the fixture lookup, before a missing value reaches a mock or UI action.
export function mustExist<T>(value: T): NonNullable<T> {
  if (value == null) throw new Error(`Expected a test value, received ${value}`);
  return value;
}
