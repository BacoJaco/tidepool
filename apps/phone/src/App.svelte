<script lang="ts">
  import { t, type MessageKey } from '@tidepool/core';

  const tabs = ['snap', 'heart', 'question', 'add', 'glance'] as const;
  type Tab = (typeof tabs)[number];
  let active: Tab = $state('snap');
</script>

<main>
  <h1 class="pixel">{t('app.name')}</h1>
  <p>{t('scaffold.phone')}</p>
  <p class="muted">{t(`phone.tab.${active}` as MessageKey)}</p>
</main>

<nav aria-label="Tabs">
  {#each tabs as tab (tab)}
    <button class:active={active === tab} onclick={() => (active = tab)}>
      {t(`phone.tab.${tab}` as MessageKey)}
    </button>
  {/each}
</nav>

<style>
  main {
    padding: calc(var(--space-3) + env(safe-area-inset-top)) var(--space-2) 96px;
  }
  h1 {
    color: var(--accent);
    font-size: var(--fs-28);
  }
  .muted {
    color: var(--text-muted);
  }
  nav {
    position: fixed;
    inset: auto 0 0 0;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    padding-bottom: env(safe-area-inset-bottom);
    background: var(--surface-1);
    border-top: 1px solid color-mix(in srgb, var(--metal) 30%, transparent);
  }
  button {
    min-height: 56px;
    background: none;
    border: 0;
    color: var(--text-muted);
    font: inherit;
    font-size: var(--fs-12);
  }
  button.active {
    color: var(--accent);
  }
</style>
