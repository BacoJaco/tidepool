import { en } from './en.ts';

export type MessageKey = keyof typeof en;

export function hasMessage(key: string): key is MessageKey {
  return Object.hasOwn(en, key);
}

/** Look up a user-facing string. `{name}` placeholders are replaced from `vars`. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const template: string = en[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}
