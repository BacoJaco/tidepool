<script lang="ts">
  import { t, type Space, type SyncService } from '@tidepool/core';
  import Card from './Card.svelte';

  let { sync, space }: { sync: SyncService; space: Space | null } = $props();

  let code = $state('');
  let busy = $state(false);
  let error = $state('');
  let copied = $state(false);

  const expired = $derived(
    !space?.inviteExpiresAt || new Date(space.inviteExpiresAt).getTime() <= Date.now(),
  );
  const pretty = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
  const when = (iso: string) =>
    new Date(iso).toLocaleString(undefined, {
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });

  async function run<T>(
    p: Promise<{ ok: true; value: T } | { ok: false; error: { message: string } }>,
  ) {
    busy = true;
    error = '';
    const res = await p;
    busy = false;
    if (!res.ok) error = res.error.message;
  }

  const create = () => run(sync.createSpace(Intl.DateTimeFormat().resolvedOptions().timeZone));
  const rotate = () => run(sync.rotateInvite());

  function join(e: SubmitEvent) {
    e.preventDefault();
    void run(sync.joinSpace(code));
  }

  async function copy() {
    if (!space?.inviteCode) return;
    await navigator.clipboard.writeText(space.inviteCode);
    copied = true;
    setTimeout(() => (copied = false), 1500);
  }
</script>

<div class="wrap stack">
  {#if space}
    <Card speaker={t('app.name')}>
      <div class="stack">
        <h2>{t('pair.waiting.title')}</h2>
        {#if space.inviteCode && !expired}
          <p class="muted">{t('pair.waiting.body', { when: when(space.inviteExpiresAt!) })}</p>
          <div class="row">
            <output class="code" aria-label="Invite code">{pretty(space.inviteCode)}</output>
            <button type="button" onclick={copy}>
              {copied ? t('common.copied') : t('common.copy')}
            </button>
          </div>
        {:else}
          <p class="muted">{t('pair.waiting.expired')}</p>
        {/if}
        <button type="button" onclick={rotate} disabled={busy}>{t('pair.waiting.newCode')}</button>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
      </div>
    </Card>
  {:else}
    <header class="stack panel">
      <h1>{t('pair.title')}</h1>
      <p class="muted">{t('pair.subtitle')}</p>
    </header>
    <Card>
      <div class="stack">
        <h2>{t('pair.create.title')}</h2>
        <p class="muted small">{t('pair.create.body')}</p>
        <button class="primary" type="button" onclick={create} disabled={busy}>
          {t('pair.create.button')}
        </button>
      </div>
    </Card>
    <Card>
      <form class="stack" onsubmit={join}>
        <h2>{t('pair.join.title')}</h2>
        <input
          class="code-input"
          aria-label={t('pair.join.title')}
          placeholder={t('pair.join.placeholder')}
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          maxlength="12"
          required
          bind:value={code}
        />
        <button type="submit" disabled={busy || code.trim().length < 8}>
          {t('pair.join.button')}
        </button>
      </form>
    </Card>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  {/if}
</div>

<style>
  .wrap {
    width: min(calc(400 * var(--P)), 100%);
    margin: 0 auto;
  }
  .code {
    font-family: var(--font-head);
    font-size: var(--fs-head);
    line-height: var(--lh-head);
    letter-spacing: var(--P);
    color: var(--accent-strong);
    padding: 0 calc(6 * var(--P)) var(--P);
    border: var(--frame-w) solid transparent;
    border-image: var(--field) 3 fill / var(--frame-w) stretch;
  }
  .code-input {
    letter-spacing: var(--P);
    text-transform: uppercase;
  }
</style>
