// Secret self-censor list: never rendered in the UI and never stored in
// plaintext in this (public) repo — the blob below is XOR-encoded and
// decoded at runtime. Recipient names matching an entry are replaced with
// the fallback greeting word by the message layer.
const BLOB =
  'HhgCGDhWR1UTHmsVR1NZUxxnBwZRW1dEcgsUEFlVQEVyCxQQWVlcUXILFBBZWFdXHGcHBlFbVFcbCGsXW0BBXhEZaxFHXF5FEAQVeUFYW0JyHgkaRkM4RRAEFRtXUVY8CwUIB1RRUVNyHgkaRkRLPBoEFRBaOlBfDA4JFkE6UFcLGQABVjpQVwsZAAFWQzhXCx4JHF5VOFcLHgkSRjpTRAsICRxeVThXCh4EeVNDQTwbHwADOFRTWxZnBRJfXldScgoOF1ZRX1hyCQAeXBBbQnIJCBBZOlZfGwYSeVZZUV0QCAAXOFRbVRMFBBJWQzhGCgQCGDhAQF8bBhJ5RkdTQnIZFhJGR1NQHgEEeUVYXUQdZxYbXUJXRXIeDQZGOkFaDRkSeUFcU1FyGRMSX0A4QgoMDANBOl9ZCgIPeV9fQFkWHmsaVlldQnIEBRpdREE8EQADFlFZXlNyBAwRV1NbWh0eaxVdX148HgIOH0E6QUINHQgXOFRHWxoMEgA4VEdbGgwSAFdDOFwZDgoSQUM4XBkOChJBQ1dFchoAHVlVQDwPDA8YV0JBPBoCDR9dU1lFcg8UFFVVQDwaGAYUV0JBPBsCAhg4U11VEx5rA0dDQU9yBQ4BXEk4Rh0fFxZARDhGHR8XFkBEQTwfAkEHXRBaUxQBawBdXhJZHk0AU1BZRlUQZxESW14SXxZNFRtXEFNFC2cSBlFbElsBZwwcRlhXRB4YAhhXQjhbFxkJFkBWR1UTCBMAOF1dQhAIExVHU1lfFgprEF1TWUUNDgoWQDpCXwseawNbQ0FTHGcRGkFDElkeC2sEU15ZPA8MDxhbXlU8GxgPBzhEW0ILZwMcXVJBPBIIEgZBEFFeCgQSBzhYW0IUCBN5XFFIX3IKDhcSVFNbFg==';
const KEY = 'xmas2026';

const decode = (): string[] => {
  const raw = atob(BLOB);
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    out += String.fromCharCode(raw.charCodeAt(i) ^ KEY.charCodeAt(i % KEY.length));
  }
  return out.split('\n').filter((s) => s.length > 0);
};

const ENTRIES = decode();

const normalize = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** True when a name contains any blocked word or phrase. */
export const isCensored = (name: string): boolean => {
  const hay = normalize(name);
  if (hay.length === 0) return false;
  return ENTRIES.some((entry) => {
    const needle = normalize(entry);
    if (needle.includes(' ')) return hay.includes(needle);
    // optional trailing s/es so plurals of every entry are caught without
    // enumerating them (e.g. the singular-only entries still match plural use)
    return new RegExp(`(^| )${needle}(es|s)?( |$)`).test(hay);
  });
};

/** Fallback greeting word used on the snow when a name is censored. */
export const CENSOR_FALLBACK = 'everyone';

/** Entry count (words and phrases); exposed for self-checks only. */
export const CENSOR_COUNT = ENTRIES.length;