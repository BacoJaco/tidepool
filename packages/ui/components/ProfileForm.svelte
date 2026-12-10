<script lang="ts">
  import {
    detectTimezone,
    listTimezones,
    OpenMeteoGeocoder,
    t,
    type Avatar,
    type MessageKey,
    type Place,
    type Profile,
    type SyncService,
    type TempUnit,
  } from '@tidepool/core';
  import { onMount, untrack } from 'svelte';
  import { AVATAR_EMOJI } from '../tokens/index.ts';
  import CharacterSprite from './CharacterSprite.svelte';

  let {
    sync,
    initial = null,
    submitLabel,
    onSaved,
  }: {
    sync: SyncService;
    initial?: Profile | null;
    submitLabel: string;
    onSaved?: () => void;
  } = $props();

  const geocoder = new OpenMeteoGeocoder();
  const zones = listTimezones();
  // The form edits a copy: later changes to `initial` (e.g. a sync refresh) must not reset it.
  const start = untrack(() => initial);

  let avatars: Avatar[] = $state([]);
  let avatarId: string | null = $state(start?.avatarId ?? null);
  let displayName = $state(start?.displayName ?? '');
  let timezone = $state(start?.timezone ?? detectTimezone());
  let cityLabel: string | null = $state(start?.cityLabel ?? null);
  let lat: number | null = $state(start?.lat ?? null);
  let lon: number | null = $state(start?.lon ?? null);
  let sleepStart = $state(start?.sleepStart ?? '');
  let sleepEnd = $state(start?.sleepEnd ?? '');
  let tempUnit: TempUnit = $state(start?.tempUnit ?? 'F');

  let query = $state('');
  let places: Place[] = $state([]);
  let searched = $state(false);
  let busy = $state(false);
  let error = $state('');
  let saved = $state(false);

  onMount(async () => {
    const res = await sync.listAvatars();
    if (res.ok) avatars = res.value;
  });

  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  function onQuery() {
    clearTimeout(searchTimer);
    searched = false;
    searchTimer = setTimeout(async () => {
      controller?.abort();
      controller = new AbortController();
      try {
        places = await geocoder.search(query, controller.signal);
        searched = query.trim().length >= 2;
      } catch {
        places = [];
      }
    }, 300);
  }

  function pick(p: Place) {
    cityLabel = p.label;
    lat = p.lat;
    lon = p.lon;
    if (p.timezone && zones.includes(p.timezone)) timezone = p.timezone;
    query = '';
    places = [];
    searched = false;
  }

  function clearCity() {
    cityLabel = lat = lon = null;
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    saved = false;
    const name = displayName.trim();
    if (!avatarId) return void (error = t('profile.avatarRequired'));
    if (name.length < 1 || name.length > 40) return void (error = t('profile.nameRequired'));
    busy = true;
    const res = await sync.saveProfile({
      displayName: name,
      avatarId,
      timezone,
      cityLabel,
      lat,
      lon,
      sleepStart: sleepStart || null,
      sleepEnd: sleepEnd || null,
      tempUnit,
    });
    busy = false;
    if (res.ok) {
      saved = true;
      onSaved?.();
    } else error = res.error.message;
  }
</script>

<form class="stack" onsubmit={submit}>
  <h3 class="group">{t('profile.groupYou')}</h3>
  <fieldset class="stack">
    <legend>{t('profile.avatar')}</legend>
    <div class="avatars">
      {#each avatars as a (a.id)}
        <label class="avatar" class:selected={avatarId === a.id}>
          <input type="radio" name="avatar" value={a.id} bind:group={avatarId} class="sr-only" />
          {#if a.id === 'fish' || a.id === 'turtle'}
            <CharacterSprite kind={a.id} />
          {:else}
            <span class="emoji" aria-hidden="true">{AVATAR_EMOJI[a.id] ?? '✨'}</span>
          {/if}
          <span>{t(`avatar.${a.id}` as MessageKey)}</span>
        </label>
      {/each}
    </div>
  </fieldset>

  <label class="field">
    {t('profile.displayName')}
    <input maxlength="40" autocomplete="nickname" required bind:value={displayName} />
  </label>

  <h3 class="group rule">{t('profile.groupPlace')}</h3>
  <div class="field stack">
    <span>{t('profile.city')} <span class="small">({t('common.optional')})</span></span>
    {#if cityLabel}
      <div class="row">
        <strong>{cityLabel}</strong>
        <button type="button" class="link" onclick={clearCity}>{t('profile.cityClear')}</button>
      </div>
    {:else}
      <input
        type="search"
        placeholder={t('profile.citySearch')}
        aria-label={t('profile.citySearch')}
        bind:value={query}
        oninput={onQuery}
      />
      {#if places.length}
        <ul class="places" role="listbox" aria-label={t('profile.city')}>
          {#each places as p (p.label + p.lat + p.lon)}
            <li><button type="button" onclick={() => pick(p)}>{p.label}</button></li>
          {/each}
        </ul>
      {:else if searched}
        <span class="small muted">{t('profile.cityNone')}</span>
      {/if}
    {/if}
    <span class="small muted">{t('profile.cityHint')}</span>
  </div>

  <label class="field">
    {t('profile.timezone')}
    <select bind:value={timezone}>
      {#each zones as z (z)}<option value={z}>{z.replaceAll('_', ' ')}</option>{/each}
    </select>
  </label>

  <div class="field stack">
    <span>{t('profile.sleep')} <span class="small">({t('common.optional')})</span></span>
    <div class="row">
      <label class="row small">
        {t('profile.sleepFrom')} <input type="time" bind:value={sleepStart} />
      </label>
      <label class="row small">
        {t('profile.sleepTo')} <input type="time" bind:value={sleepEnd} />
      </label>
    </div>
    <span class="small muted">{t('profile.sleepHint')}</span>
  </div>

  <fieldset class="row">
    <legend class="small muted">{t('profile.tempUnit')}</legend>
    <label class="row"><input type="radio" value="F" bind:group={tempUnit} /> °F</label>
    <label class="row"><input type="radio" value="C" bind:group={tempUnit} /> °C</label>
  </fieldset>

  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if saved && initial}<p class="small muted" role="status">{t('profile.saved')}</p>{/if}

  <button class="primary" type="submit" disabled={busy}>
    {busy ? t('common.saving') : submitLabel}
  </button>
</form>

<style>
  .group {
    font-family: var(--font-small);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    color: var(--ink-soft);
    text-transform: uppercase;
    letter-spacing: var(--P);
  }
  .group.rule {
    border-top: var(--P) solid var(--rule);
    padding-top: var(--space-2);
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
  }
  legend {
    padding: 0;
    margin-bottom: var(--space-1);
  }
  .avatars {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(90 * var(--P)), 1fr));
    gap: var(--space-1);
  }
  .avatar {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-1);
    padding: var(--space-1);
    border: var(--frame-w) solid transparent;
    border-image: var(--frame) 3 fill / var(--frame-w) stretch;
    cursor: pointer;
  }
  .avatar.selected {
    color: var(--accent-strong);
    outline: var(--P) solid var(--accent-strong);
    outline-offset: var(--P);
  }
  .avatar:has(input:focus-visible) {
    outline: var(--P) solid var(--accent-strong);
    outline-offset: var(--P);
  }
  .emoji {
    font-size: 40px;
  }
  .places {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .places button {
    width: 100%;
    text-align: left;
  }
  input[type='radio']:not(.sr-only) {
    min-height: auto;
  }
</style>
