const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Generate a RFC 4122 UUID v4 using the platform CSPRNG. */
export function generateUuidV4(): string {
  return globalThis.crypto.randomUUID();
}

export function generateUuids(count: number): string[] {
  const n = Math.max(1, Math.min(Math.floor(count) || 1, 1000));
  return Array.from({ length: n }, () => generateUuidV4());
}

export function isUuidV4(value: string): boolean {
  return UUID_V4.test(value);
}
