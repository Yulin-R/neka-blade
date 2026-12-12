// Content definitions are shared; mutable equipment state lives on each instance.
export function freezeDefinition(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freezeDefinition);
    Object.freeze(value);
  }
  return value;
}
