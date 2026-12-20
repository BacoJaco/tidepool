<script lang="ts">
  // Your character: how it looks (see AvatarEditor) and, for the fish, the water ball.
  import { t, type SyncService, type SyncState } from '@tidepool/core';
  import AvatarEditor from './AvatarEditor.svelte';

  let { sync, app }: { sync: SyncService; app: SyncState } = $props();

  let busy = $state(false);
  let error = $state('');
  const on = $derived(app.me?.theme?.fishBall === true);
  const kind = $derived(app.me?.avatarId === 'fish' ? 'fish' : 'turtle');

  async function toggle() {
    busy = true;
    error = '';
    const res = await sync.saveTheme({ fishBall: !on });
    busy = false;
    if (!res.ok) error = res.error.message;
  }
</script>

<div class="stack groups">
  {#key kind}
    <AvatarEditor {sync} {app} {kind} />
  {/key}
  {#if kind === 'fish'}
    <section class="stack" aria-labelledby="ball-label">
      <div class="row">
        <div class="text">
          <p id="ball-label">{t('settings.fishBall')}</p>
          <p class="muted small" id="ball-hint">{t('settings.fishBallHint')}</p>
        </div>
        <button
          class:primary={on}
          role="switch"
          aria-checked={on}
          aria-labelledby="ball-label"
          aria-describedby="ball-hint"
          disabled={busy}
          onclick={toggle}
        >
          {on ? t('settings.fishBallOn') : t('settings.fishBallOff')}
        </button>
      </div>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    </section>
  {/if}
</div>

<style>
  .groups :global(section + section) {
    border-top: var(--P) solid var(--rule);
    padding-top: var(--space-2);
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .text {
    flex: 1;
  }
  .text p {
    margin: 0;
  }
  button {
    min-width: calc(60 * var(--P));
  }
</style>
