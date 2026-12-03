/** Replaces a secret, in raw and URL-encoded form, so that it never reaches the client. */
export function redactSecret(text: string, secret: string): string {
  const forms = [
    secret,
    encodeURIComponent(secret),
    new URLSearchParams({ s: secret }).toString().slice(2),
  ];
  return forms.reduce((result, form) => result.replaceAll(form, "[redacted]"), text);
}
