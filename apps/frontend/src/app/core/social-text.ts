import type { LocaleService } from './locale.service';

/** What the server's refusal means, in words; `name`: the other player. Null when the code is not one of ours. */
export function socialText(locale: LocaleService, code: string | null | undefined, name?: string | null): string | null {
  if (!code || !/^[A-Z_]+$/.test(code)) return null;
  const named = name ? locale.t(`${code}:name`) : '';
  if (named && named !== `${code}:name`) return named.replace('{name}', name!);
  const text = locale.t(code);
  return text === code ? null : text;
}

/** The code of a failed request, or of a refused chat line. */
export function errorCode(error: any): string {
  return String(error?.error?.code ?? error?.error?.message ?? error?.message ?? '');
}
