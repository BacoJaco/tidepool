// The phone app's sections, and which one a notification opens.

export const TABS = ['home', 'snap', 'question', 'today', 'us', 'next', 'settings'] as const;
export type Tab = (typeof TABS)[number];

/** Tab names the server still sends, from before there were three sections. */
const OLD: Readonly<Record<string, Tab>> = { heart: 'home', glance: 'home', add: 'next' };

export function tabFor(name: string | null | undefined): Tab {
  if (!name) return 'home';
  if ((TABS as readonly string[]).includes(name)) return name as Tab;
  return Object.hasOwn(OLD, name) ? (OLD[name] as Tab) : 'home';
}
