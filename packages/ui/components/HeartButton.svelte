<script lang="ts">
  // "Thinking of you": one tap sends a heart. A little burst of pixel hearts on send, a short
  // buzz on phones, and today's tally underneath. Presentational: the caller does the sending.
  import { t } from '@tidepool/core/i18n';
  import Icon from './Icon.svelte';

  let {
    onSend,
    tally = null,
    partnerName = '',
    big = false,
    disabled = false,
  }: {
    /** Sends the heart; resolves to an error message, or null when it went through. */
    onSend: () => Promise<string | null>;
    tally?: { mine: number; theirs: number } | null;
    partnerName?: string;
    /** The phone's Heart tab: a large button. */
    big?: boolean;
    disabled?: boolean;
  } = $props();

  /** Nothing to count yet: leave the line out. */
  const counted = $derived(tally && tally.mine + tally.theirs > 0 ? tally : null);

  let bursts: number[] = $state([]);
  let status = $state('');
  let failed = $state(false);
  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  let n = 0;

  async function send() {
    const id = ++n;
    bursts = [...bursts, id];
    setTimeout(() => (bursts = bursts.filter((b) => b !== id)), 900);
    navigator.vibrate?.(30);
    const error = await onSend();
    failed = error !== null;
    status = error ?? t('hearts.sent');
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => (status = ''), 2500);
  }
</script>

<div class="wrap" class:big>
  <button type="button" class="heart primary" {disabled} onclick={send}>
    <Icon name="heart" scale={big ? 4 : 1} />
    <span>{t('hearts.send')}</span>
    {#each bursts as b (b)}
      <span class="burst" aria-hidden="true">
        {#each [0, 1, 2, 3, 4] as i (i)}
          <i style:--dx={`${(i - 2) * 9}`} style:--d={`${i * 40}ms`}>
            <Icon name="heart" scale={1} />
          </i>
        {/each}
      </span>
    {/each}
  </button>
  <p
    class="small status"
    class:glass={!big && (status || counted)}
    class:error={failed}
    class:muted={!failed}
    role="status"
  >
    {#if status}
      {status}
    {:else if counted}
      {t('hearts.tally', { mine: counted.mine, name: partnerName, theirs: counted.theirs })}
    {/if}
  </p>
</div>

<style>
  .wrap {
    display: grid;
    justify-items: center;
    gap: calc(2 * var(--P));
  }
  .heart {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: calc(4 * var(--P));
  }
  .big .heart {
    flex-direction: column;
    padding: var(--space-3) var(--space-4);
  }
  .status {
    margin: 0;
    min-height: var(--lh-small);
    max-width: calc(100vw - 2 * var(--space-2));
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .burst {
    position: absolute;
    left: 50%;
    top: 0;
    pointer-events: none;
  }
  .burst i {
    position: absolute;
    color: var(--accent-strong);
    animation: rise 0.8s steps(8) var(--d) both;
  }
  @keyframes rise {
    from {
      transform: translate(-50%, 0);
      opacity: 1;
    }
    to {
      transform: translate(calc(var(--dx) * var(--P) - 50%), calc(-28 * var(--P)));
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .burst {
      display: none;
    }
  }
</style>
