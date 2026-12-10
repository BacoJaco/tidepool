<script lang="ts">
  import { t, WEATHER_ATTRIBUTION, type SyncService, type SyncState } from '@tidepool/core';
  import AccountSettings from './AccountSettings.svelte';
  import CharacterSettings from './CharacterSettings.svelte';
  import Card from './Card.svelte';
  import Icon from './Icon.svelte';
  import ProfileForm from './ProfileForm.svelte';
  import type { Snippet } from 'svelte';

  let {
    sync,
    app,
    version,
    extra,
  }: {
    sync: SyncService;
    app: SyncState;
    version: string;
    /** App-specific settings cards, shown before Account. */
    extra?: Snippet;
  } = $props();
</script>

<div class="stack page">
  <header class="glass head">
    <Icon name="settings" />
    <h2>{t('settings.title')}</h2>
  </header>

  <Card>
    <section class="stack" aria-labelledby="profile-h">
      <h2 id="profile-h">{t('settings.profile')}</h2>
      {#key app.me?.userId}
        <ProfileForm {sync} initial={app.me} submitLabel={t('common.save')} />
      {/key}
    </section>
  </Card>

  {#if app.me?.avatarId === 'fish'}
    <Card>
      <CharacterSettings {sync} {app} />
    </Card>
  {/if}

  {@render extra?.()}

  <Card>
    <div class="stack"><AccountSettings {sync} {app} /></div>
  </Card>

  <Card>
    <section class="stack small" aria-labelledby="about-h">
      <h2 id="about-h">{t('settings.about')}</h2>
      <p class="muted">{t('settings.version', { version })}</p>
      <p>
        <a href={WEATHER_ATTRIBUTION.url} target="_blank" rel="noopener noreferrer">
          {WEATHER_ATTRIBUTION.text}
        </a>
      </p>
      <p class="muted">{t('settings.licenses')}: {t('settings.licensesSoon')}</p>
    </section>
  </Card>
</div>

<style>
  .page {
    width: min(640px, 100%);
    margin: 0 auto;
    gap: var(--space-3);
  }
  .head {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    width: fit-content;
    color: var(--accent-strong);
  }
</style>
