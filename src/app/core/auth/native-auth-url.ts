/**
 * Google sign-in inside the Android app happens in the phone's browser. When it finishes, the browser opens this
 * link, which Android hands back to the app (see the intent-filter in AndroidManifest.xml).
 * The same address must be listed under Supabase > Authentication > URL Configuration > Redirect URLs.
 */
export const NATIVE_OAUTH_REDIRECT = 'in.surakshasoftware.swarnasuraksha://auth/callback';

export interface NativeAuthResult {
  code: string | null;
  error: string | null;
}

/** Reads the sign-in result from the link that reopened the app. Returns null for any other link. */
export function parseNativeAuthUrl(url: string): NativeAuthResult | null {
  if (!url.startsWith(NATIVE_OAUTH_REDIRECT)) return null;
  const rest = url.slice(NATIVE_OAUTH_REDIRECT.length);
  if (rest !== '' && rest[0] !== '?' && rest[0] !== '#') return null;

  const hashIndex = rest.indexOf('#');
  const query = rest[0] === '?' ? rest.slice(1, hashIndex >= 0 ? hashIndex : undefined) : '';
  const hash = hashIndex >= 0 ? rest.slice(hashIndex + 1) : '';

  // The provider may report errors in the query or in the fragment.
  const params = new URLSearchParams(query);
  new URLSearchParams(hash).forEach((value, key) => { if (!params.has(key)) params.set(key, value); });

  return { code: params.get('code'), error: params.get('error_description') ?? params.get('error') };
}