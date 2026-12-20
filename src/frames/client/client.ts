/**
 * Whether `url` is an absolute `https:` URL suitable for opening from external CLI text.
 *
 * @param url Candidate URL from the local service.
 *
 * @returns `true` for an HTTPS URL without credentials, control characters or invisible format characters.
 */
export function isHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);

    return parsed.protocol === 'https:' && !parsed.username && !parsed.password && !/[\p{Cc}\p{Cf}]/u.test(url);
  } catch {
    return false;
  }
}
