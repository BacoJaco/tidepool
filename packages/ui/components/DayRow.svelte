<script lang="ts">
  // One day on the Us timeline: both snapshots and the question on a single line. It opens in
  // place to show larger photos and both answers.
  import { t, type Snapshot } from '@tidepool/core';
  import type { DayBlock } from '../data/timeline.ts';
  import Icon from './Icon.svelte';

  let {
    day,
    urls,
    me,
    partnerName,
    onPhoto,
  }: {
    day: DayBlock;
    urls: Readonly<Record<string, string>>;
    me: string;
    partnerName: string;
    onPhoto: (s: Snapshot) => void;
  } = $props();

  let open = $state(false);
  const uid = $props.id();

  const label = $derived(
    new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${day.day}T12:00:00Z`)),
  );
  const mine = $derived(day.question?.answers.find((a) => a.createdBy === me) ?? null);
  const theirs = $derived(day.question?.answers.find((a) => a.createdBy !== me) ?? null);
  const photos = $derived([
    { snap: day.mine, them: false, who: t('snap.you') },
    { snap: day.theirs, them: true, who: partnerName },
  ]);
</script>

<article class="panel day">
  <button
    type="button"
    class="line"
    aria-expanded={open}
    aria-controls="{uid}-more"
    onclick={() => (open = !open)}
  >
    <span class="date small">{label}</span>
    {#if day.mine || day.theirs}
      <span class="minis" aria-hidden="true">
        {#each photos as p (p.them)}
          {#if p.snap && urls[p.snap.thumbPath]}
            <img class:them={p.them} src={urls[p.snap.thumbPath]} alt="" loading="lazy" />
          {:else}<span class="blank"></span>{/if}
        {/each}
      </span>
    {/if}
    <span class="text small">{day.question?.prompt.text ?? t('us.snapsOnly')}</span>
    <span class="arrow" class:open><Icon name="chevron" scale={1} /></span>
  </button>

  <div id="{uid}-more" class="more" hidden={!open}>
    {#if day.question}
      <p class="prompt">{day.question.prompt.text}</p>
      <div class="pair">
        <div class="answer">
          <p class="who small">{t('question.you')}</p>
          {#if mine}<p class="body">{mine.body}</p>
          {:else}<p class="muted small">{t('question.youDidntAnswer')}</p>{/if}
        </div>
        <div class="answer theirs">
          <p class="who small">{partnerName}</p>
          {#if theirs}<p class="body">{theirs.body}</p>
          {:else}
            <!-- Without your own answer, theirs stays hidden, so don't say they skipped it. -->
            <p class="muted small">
              {mine ? t('question.didntAnswer', { name: partnerName }) : t('question.hidden')}
            </p>
          {/if}
        </div>
      </div>
    {/if}
    {#if day.mine || day.theirs}
      <div class="pair photos">
        {#each photos as p (p.them)}
          <div class="shot" class:theirs={p.them}>
            {#if p.snap}
              {@const s = p.snap}
              <button
                type="button"
                class="photo"
                aria-label={p.them
                  ? t('snap.photoOf', { name: partnerName, day: label })
                  : t('snap.yourPhoto', { day: label })}
                onclick={() => onPhoto(s)}
              >
                {#if urls[s.thumbPath]}<img src={urls[s.thumbPath]} alt="" />{/if}
              </button>
            {:else}
              <span class="none small muted">
                {p.them && !day.mine ? t('snap.hidden') : t('snap.missing')}
              </span>
            {/if}
            <span class="who small">{p.who}</span>
          </div>
        {/each}
      </div>
    {/if}
  </div>
</article>

<style>
  .day {
    padding: 0;
  }
  .line {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    width: 100%;
    padding: calc(3 * var(--P)) calc(5 * var(--P));
    border: 0;
    border-image: none;
    background: none;
    color: var(--ink);
    text-align: left;
  }
  .date {
    flex: none;
    color: var(--ink-soft);
  }
  .minis {
    display: flex;
    flex: none;
    gap: calc(2 * var(--P));
  }
  .minis img,
  .blank {
    box-sizing: border-box;
    width: calc(18 * var(--P));
    height: calc(24 * var(--P));
    object-fit: cover;
    border: var(--P) solid var(--accent);
  }
  .minis img.them {
    border-color: var(--partner);
  }
  .blank {
    border: var(--P) dashed var(--rule);
  }
  .text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .arrow {
    flex: none;
    color: var(--ink-soft);
  }
  .arrow.open {
    transform: rotate(180deg);
  }
  .more {
    display: grid;
    gap: var(--space-1);
    padding: calc(2 * var(--P)) calc(5 * var(--P)) calc(5 * var(--P));
  }
  .more[hidden] {
    display: none;
  }
  .more p {
    margin: 0;
  }
  .prompt {
    font-family: var(--font-heading);
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-1);
  }
  .photos {
    max-width: calc(300 * var(--P));
  }
  .answer {
    padding-left: calc(5 * var(--P));
    border-left: calc(2 * var(--P)) solid var(--accent);
  }
  .answer.theirs {
    border-left-color: var(--partner);
  }
  .who {
    color: var(--accent-strong);
  }
  .theirs .who {
    color: var(--partner-strong);
  }
  .body {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .shot {
    display: grid;
    gap: calc(2 * var(--P));
    align-content: start;
  }
  .photo {
    display: block;
    width: 100%;
    min-height: 0;
    padding: 0;
    border: 0;
    border-image: none;
    background: var(--rule);
  }
  .photo img,
  .none {
    display: block;
    box-sizing: border-box;
    width: 100%;
    aspect-ratio: 3 / 4;
    object-fit: cover;
    border: calc(2 * var(--P)) solid var(--accent);
  }
  .theirs .photo img {
    border-color: var(--partner);
  }
  .none {
    display: grid;
    place-items: center;
    padding: var(--space-1);
    text-align: center;
    border: calc(2 * var(--P)) dashed var(--rule);
  }
</style>
