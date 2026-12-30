<script lang="ts">
  // On someone's birthday, a message on the beach all day, by the clock where they are.
  import { t, type Profile } from '@tidepool/core';
  import { isBirthday } from '../scene/time.ts';
  import Icon from './Icon.svelte';

  let { me, partner, now }: { me: Profile | null; partner: Profile | null; now: Date } = $props();

  const lines = $derived([
    ...(me && isBirthday(now, me) ? [t('birthday.you', { name: me.displayName })] : []),
    ...(partner && isBirthday(now, partner)
      ? [t('birthday.partner', { name: partner.displayName })]
      : []),
  ]);
</script>

{#each lines as line (line)}
  <p class="glass birthday" role="status">
    <Icon name="cake" /><span>{line}</span><Icon name="cake" />
  </p>
{/each}

<style>
  .birthday {
    --frame-w: calc(6 * var(--P));
    display: flex;
    align-items: center;
    justify-content: center;
    gap: calc(8 * var(--P));
    width: max-content;
    max-width: calc(100vw - 2 * var(--space-1));
    text-wrap: balance;
    margin: 0;
    color: var(--accent-strong);
    font-family: var(--font-head);
    font-size: var(--fs-head);
    line-height: var(--lh-head);
    text-align: center;
    animation: pop 0.3s steps(4) both;
  }
  span {
    min-width: 0;
    overflow-wrap: break-word;
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: translateY(calc(12 * var(--P)));
    }
  }
</style>
