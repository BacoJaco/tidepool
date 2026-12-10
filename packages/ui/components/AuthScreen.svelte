<script lang="ts">
  import { t, type SyncService } from '@tidepool/core';
  import Card from './Card.svelte';

  let { sync }: { sync: SyncService } = $props();

  type Mode = 'signIn' | 'signUp' | 'forgot';
  let mode: Mode = $state('signIn');
  let email = $state('');
  let password = $state('');
  let busy = $state(false);
  let error = $state('');
  let notice = $state('');

  function switchTo(m: Mode) {
    mode = m;
    error = notice = '';
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = notice = '';
    if (mode === 'signUp' && password.length < 10) {
      error = t('auth.passwordTooShort');
      return;
    }
    busy = true;
    try {
      if (mode === 'signIn') {
        const res = await sync.signIn(email.trim(), password);
        if (!res.ok) error = res.error.message;
      } else if (mode === 'signUp') {
        const res = await sync.signUp(email.trim(), password);
        if (!res.ok) error = res.error.message;
        else if (res.value.needsConfirmation) {
          notice = t('auth.checkEmail');
          mode = 'signIn';
        } else {
          const signIn = await sync.signIn(email.trim(), password);
          if (!signIn.ok) error = signIn.error.message;
        }
      } else {
        const res = await sync.requestPasswordReset(email.trim());
        if (res.ok) notice = t('auth.resetSent');
        else error = res.error.message;
      }
    } finally {
      busy = false;
    }
  }
</script>

<div class="wrap">
  <Card>
    <form class="stack" onsubmit={submit}>
      <h1 class="pixel brand">{t('app.name')}</h1>
      <h2>
        {mode === 'signIn'
          ? t('auth.signIn.title')
          : mode === 'signUp'
            ? t('auth.signUp.title')
            : t('auth.forgot.title')}
      </h2>

      {#if notice}<p class="notice" role="status">{notice}</p>{/if}

      <label class="field">
        {t('auth.email')}
        <input type="email" autocomplete="email" required bind:value={email} />
      </label>

      {#if mode !== 'forgot'}
        <label class="field">
          {t('auth.password')}
          <input
            type="password"
            required
            minlength={mode === 'signUp' ? 10 : undefined}
            autocomplete={mode === 'signUp' ? 'new-password' : 'current-password'}
            bind:value={password}
          />
          {#if mode === 'signUp'}<span class="small muted">{t('auth.passwordHint')}</span>{/if}
        </label>
      {/if}

      {#if error}<p class="error" role="alert">{error}</p>{/if}

      <button class="primary" type="submit" disabled={busy}>
        {mode === 'signIn'
          ? t('auth.signIn')
          : mode === 'signUp'
            ? t('auth.signUp')
            : t('auth.sendReset')}
      </button>

      <div class="links">
        {#if mode === 'signIn'}
          <button type="button" class="link" onclick={() => switchTo('signUp')}>
            {t('auth.toSignUp')}
          </button>
          <button type="button" class="link" onclick={() => switchTo('forgot')}>
            {t('auth.toForgot')}
          </button>
        {:else}
          <button type="button" class="link" onclick={() => switchTo('signIn')}>
            {t('auth.toSignIn')}
          </button>
        {/if}
      </div>
    </form>
  </Card>
</div>

<style>
  .wrap {
    width: min(420px, 100%);
    margin: 0 auto;
  }
  .brand {
    color: var(--accent);
    font-size: var(--fs-28);
  }
  .links {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }
</style>
