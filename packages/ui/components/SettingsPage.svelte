<script lang="ts">
  import { t, WEATHER_ATTRIBUTION, type SyncService, type SyncState } from '@tidepool/core';
  import type { Snippet } from 'svelte';
  import type { IconName } from '../look/icons.ts';
  import AccountSettings from './AccountSettings.svelte';
  import Card from './Card.svelte';
  import CharacterSettings from './CharacterSettings.svelte';
  import Icon from './Icon.svelte';
  import ExportData from './ExportData.svelte';
  import LookSettings from './LookSettings.svelte';
  import type { SaveFile } from '../data/save-file.ts';
  import Notices from './Notices.svelte';
  import NotifySettings from './NotifySettings.svelte';
  import ProfileForm from './ProfileForm.svelte';

  let {
    sync,
    app,
    version,
    extra,
    extraLabel = '',
    notifications = false,
    notifyChannel = 'desktop',
    pushControl,
    saveFile,
  }: {
    sync: SyncService;
    app: SyncState;
    version: string;
    /** An app-specific section (the desktop's "This PC"). */
    extra?: Snippet | undefined;
    extraLabel?: string;
    /** Show notification choices. */
    notifications?: boolean;
    /** Which switches to show: desktop toasts or phone push. */
    notifyChannel?: 'desktop' | 'phone';
    /** The phone's "Turn on notifications" control. */
    pushControl?: Snippet | undefined;
    /** How to save the data export; the browser's download by default. */
    saveFile?: SaveFile | undefined;
  } = $props();

  type SectionId = 'profile' | 'look' | 'character' | 'notify' | 'extra' | 'account' | 'about';
  interface Section {
    id: SectionId;
    label: string;
    icon: IconName;
  }

  const sections = $derived(
    [
      { id: 'profile', label: t('settings.profile'), icon: 'heart' },
      { id: 'look', label: t('settings.look'), icon: 'sun' },
      app.me?.avatarId === 'fish'
        ? { id: 'character', label: t('settings.character'), icon: 'shell' }
        : null,
      notifications ? { id: 'notify', label: t('settings.notifications'), icon: 'bell' } : null,
      extra ? { id: 'extra', label: extraLabel, icon: 'home' } : null,
      { id: 'account', label: t('settings.account'), icon: 'settings' },
      { id: 'about', label: t('settings.about'), icon: 'question' },
    ].filter((s): s is Section => s !== null),
  );

  let chosen: SectionId = $state('profile');
  // A section can disappear (e.g. Character after switching to the turtle); fall back to Profile.
  const current = $derived(sections.some((s) => s.id === chosen) ? chosen : 'profile');

  /** Arrow keys move between tabs, as in any tab list. */
  function onKey(e: KeyboardEvent) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = sections.findIndex((s) => s.id === current);
    const next = sections[(i + step + sections.length) % sections.length];
    if (!next) return;
    chosen = next.id;
    document.getElementById(`settings-tab-${next.id}`)?.focus();
  }
</script>

<div class="stack page">
  <header class="glass head">
    <div class="title">
      <Icon name="settings" />
      <h2>{t('settings.title')}</h2>
    </div>
    <div
      class="tabs"
      role="tablist"
      aria-label={t('settings.title')}
      tabindex="-1"
      onkeydown={onKey}
    >
      {#each sections as s (s.id)}
        <button
          id="settings-tab-{s.id}"
          class="tab"
          class:on={current === s.id}
          role="tab"
          aria-selected={current === s.id}
          aria-controls="settings-panel"
          tabindex={current === s.id ? 0 : -1}
          onclick={() => (chosen = s.id)}
        >
          <Icon name={s.icon} scale={1} />{s.label}
        </button>
      {/each}
    </div>
  </header>

  <div id="settings-panel" role="tabpanel" aria-labelledby="settings-tab-{current}">
    {#if current === 'profile'}
      <Card>
        {#key app.me?.userId}
          <ProfileForm {sync} initial={app.me} submitLabel={t('common.save')} />
        {/key}
      </Card>
    {:else if current === 'look'}
      <Card><LookSettings {sync} {app} /></Card>
    {:else if current === 'character'}
      <Card><CharacterSettings {sync} {app} /></Card>
    {:else if current === 'notify'}
      <Card><NotifySettings {sync} {app} channel={notifyChannel} {pushControl} /></Card>
    {:else if current === 'extra'}
      {@render extra?.()}
    {:else if current === 'account'}
      <Card>
        <div class="stack groups">
          <ExportData {sync} {...saveFile ? { saveFile } : {}} />
          <AccountSettings {sync} {app} />
        </div>
      </Card>
    {:else}
      <Card>
        <section class="stack small" aria-labelledby="about-h">
          <h2 id="about-h">{t('settings.about')}</h2>
          <p class="muted">{t('settings.version', { version })}</p>
          <p>
            <a href={WEATHER_ATTRIBUTION.url} target="_blank" rel="noopener noreferrer">
              {WEATHER_ATTRIBUTION.text}
            </a>
          </p>
          <Notices />
        </section>
      </Card>
    {/if}
  </div>
</div>

<style>
  .page {
    width: min(calc(520 * var(--P)), 100%);
    margin: 0 auto;
    gap: var(--space-1);
  }
  .head {
    display: flex;
    flex-direction: column;
    gap: calc(4 * var(--P));
  }
  .title {
    display: flex;
    align-items: center;
    gap: calc(4 * var(--P));
    color: var(--accent-strong);
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: calc(3 * var(--P));
  }
  .tab {
    display: flex;
    align-items: center;
    gap: calc(3 * var(--P));
    padding: 0 calc(5 * var(--P)) var(--P);
    color: var(--ink-soft);
  }
  .tab.on {
    color: var(--on-accent);
    border-image: var(--btn) 3 fill / var(--frame-w) stretch;
  }
  /* Groups inside one card (sign-out, leave, delete) get a rule between them. */
  .groups :global(section + section) {
    border-top: var(--P) solid var(--rule);
    padding-top: var(--space-2);
  }
</style>
