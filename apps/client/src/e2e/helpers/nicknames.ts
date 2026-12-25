export function uniqueNickname(prefix: string): string {
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${prefix}${suffix}`.slice(0, 15);
}
