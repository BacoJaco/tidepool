<script lang="ts">
  // The dashboard along the top of the beach: both local times, both weathers, whether your
  // partner is asleep (from their own sleep window only) and the countdown to your next plan.
  import type { NextPlan, Profile } from '@tidepool/core';
  import { countdown } from '@tidepool/core/countdown';
  import { t, type MessageKey } from '@tidepool/core/i18n';
  import { formatTemp, WEATHER_ATTRIBUTION, type CurrentWeather } from '@tidepool/core/weather';
  import { weatherIcon } from '../data/weather.svelte.ts';
  import { isAsleep } from '../scene/time.ts';
  import Icon from './Icon.svelte';

  let {
    me,
    partner,
    weather = { me: null, partner: null },
    next = null,
    note = '',
    onNext,
  }: {
    me: Profile | null;
    partner: Profile | null;
    weather?: { me: CurrentWeather | null; partner: CurrentWeather | null };
    next?: NextPlan | null;
    note?: string;
    /** Clicking the countdown (e.g. to open Next). */
    onNext?: () => void;
  } = $props();

  let now = $state(new Date());
  // Tick on the minute boundary, so the clock flips when the real one does.
  $effect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      now = new Date();
      timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    return () => clearTimeout(timer);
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

  const asleep = $derived(
    partner ? isAsleep(now, partner.timezone, partner.sleepStart, partner.sleepEnd) : false,
  );
  const left = $derived(next ? countdown(next.startsAt, now) : '');
  const nextText = $derived(next ? t('dash.next', { title: next.title, left }) : '');

  const weatherLabel = (w: CurrentWeather, p: Profile) =>
    t('dash.weather', {
      temp: formatTemp(w.tempC, me?.tempUnit ?? p.tempUnit),
      condition: t(`weather.${w.condition}` as MessageKey),
    });
</script>

{#snippet person(p: Profile, w: CurrentWeather | null, them: boolean)}
  <span class="who">
    <i class:them></i>{p.cityLabel?.split(',')[0] ?? (them ? p.displayName : t('scene.you'))}
    <b>{clock(p.timezone)}</b>
    {#if them && asleep}
      <span class="tiny" title={t('dash.asleep')} aria-label={t('dash.asleep')}>
        <Icon name="sleep" scale={1} />
      </span>
    {/if}
    {#if w}
      <span class="tiny" title={`${weatherLabel(w, p)}. ${WEATHER_ATTRIBUTION.text}`}>
        <Icon name={weatherIcon(w)} scale={1} />
        <span class="sr-only">{weatherLabel(w, p)}</span>
        <span aria-hidden="true">{formatTemp(w.tempC, me?.tempUnit ?? p.tempUnit)}</span>
      </span>
    {/if}
  </span>
{/snippet}

<div class="strip glass small">
  {#if me}{@render person(me, weather.me, false)}{/if}
  {#if partner}{@render person(partner, weather.partner, true)}{/if}
  {#if next}
    {#if onNext}
      <button type="button" class="link end next" onclick={onNext} title={nextText}>
        <Icon name="calendar" scale={1} /><span class="clip">{nextText}</span>
      </button>
    {:else}
      <span class="end next" title={nextText}>
        <Icon name="calendar" scale={1} /><span class="clip">{nextText}</span>
      </span>
    {/if}
  {:else if note}
    <span class="end muted">{note}</span>
  {/if}
</div>

<style>
  .strip {
    display: flex;
    flex: 1;
    min-width: 0;
    align-items: center;
    gap: calc(12 * var(--P));
    white-space: nowrap;
    overflow: hidden;
  }
  .who {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: calc(3 * var(--P));
  }
  b {
    font-weight: normal;
    color: var(--ink);
  }
  .tiny {
    display: inline-flex;
    align-items: center;
    gap: calc(2 * var(--P));
    color: var(--ink-soft);
  }
  i {
    display: inline-block;
    width: calc(4 * var(--P));
    height: calc(4 * var(--P));
    margin-right: var(--P);
    background: var(--accent);
  }
  i.them {
    background: var(--partner);
  }
  /* The countdown or note takes what's left and ellipsizes on narrow screens. */
  .end {
    flex: 1 1 0;
    min-width: calc(40 * var(--P));
    justify-content: flex-end;
    text-align: right;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* On a phone the countdown moves to its own line when it doesn't fit beside both people. */
  @media (max-width: 600px) {
    .strip {
      flex-wrap: wrap;
      gap: calc(3 * var(--P)) calc(12 * var(--P));
    }
    .end {
      flex: 0 1 auto;
      max-width: 100%;
      min-width: 0;
    }
  }
  .clip {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .next {
    display: inline-flex;
    align-items: center;
    gap: calc(3 * var(--P));
    color: var(--accent-strong);
  }
  button.next {
    min-height: 0;
    font: inherit;
    padding: 0;
  }
</style>
