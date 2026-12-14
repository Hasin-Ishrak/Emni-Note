/** Methods that only read. A banned account may always use them. */
export const READ_ONLY_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * True when the request must be refused because the signed in account is banned:
 * any method that can write, unless the route is account self service
 * (`@AllowWhileBanned()`). Anonymous requests are never refused here.
 */
export function isRefusedWhileBanned(input: {
  method: string;
  bannedAt: Date | null | undefined;
  allowWhileBanned: boolean;
}): boolean {
  if (!input.bannedAt) return false;
  if (input.allowWhileBanned) return false;
  return !READ_ONLY_METHODS.has(input.method.toUpperCase());
}
