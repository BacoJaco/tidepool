<script lang="ts">
  // The status strip along the top of the beach: your time, your partner's time, and a note.
  import type { Profile } from '@tidepool/core';
  import { t } from '@tidepool/core/i18n';

  let {
    me,
    partner,
    note = '',
  }: { me: Profile | null; partner: Profile | null; note?: string } = $props();

  let now = $state(new Date());
  $effect(() => {
    const id = setInterval(() => (now = new Date()), 30_000);
    return () => clearInterval(id);
  });

  const clock = (tz: string | undefined) => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
        ...(tz ? { timeZone: tz } : {}),
      }).format(now);
    } catch {
      return '';
    }
  };
</script>

<div class="strip glass small">
  <span><i class="me"></i>{me?.cityLabel ?? t('scene.you')} {clock(me?.timezone)}</span>
  {#if partner}
    <span>
      <i class="them"></i>{partner.cityLabel ?? partner.displayName}
      {clock(partner.timezone)}
    </span>
  {/if}
  {#if note}<span class="end muted">{note}</span>{/if}
</div>

<style>
  .strip {
    display: flex;
    align-items: center;
    gap: calc(12 * var(--P));
    white-space: nowrap;
    overflow: hidden;
  }
  i {
    display: inline-block;
    width: calc(4 * var(--P));
    height: calc(4 * var(--P));
    margin-right: calc(3 * var(--P));
    vertical-align: calc(1 * var(--P));
    background: var(--accent);
  }
  i.them {
    background: var(--partner);
  }
  .end {
    margin-left: auto;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
