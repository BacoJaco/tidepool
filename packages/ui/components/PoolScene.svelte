<script lang="ts">
  import type { Poke, PokeKind, Profile } from '@tidepool/core';
  import { t } from '@tidepool/core/i18n';
  import { DEFAULT_NOTIFY, DEFAULT_QUIET, inQuietHours, isPaused } from '@tidepool/core/prefs';
  import { onMount, untrack } from 'svelte';
  import { DIZZY_MS, DizzyMeter } from '../scene/dizzy.ts';
  import { PoolEngine, type LabelPos, type SceneActor } from '../scene/engine.ts';
  import { accentFor, type Kind } from '../scene/sprites.ts';
  import { isAsleep, phaseAt, seasonAt, type Weather } from '../scene/time.ts';
  import { playEffect } from '../sound/chime.ts';
  import Icon from './Icon.svelte';

  let {
    me,
    partner,
    weather = 'clear',
    shells = 0,
    decor = false,
    onHeart,
    heartsIn = 0,
    pokes = [],
    onPoke,
    onPokesSeen,
    watching = () => document.visibilityState === 'visible',
  }: {
    me: Profile | null;
    partner: Profile | null;
    weather?: Weather;
    shells?: number;
    /** A backdrop only: no name tags and no clicks. */
    decor?: boolean;
    /** Called when you click yourself (or use the heart button) while paired. */
    onHeart?: () => void;
    /** Counts up each time a heart arrives from your partner; plays it flying to you. */
    heartsIn?: number;
    /** Your partner's hits and kisses that haven't played yet. */
    pokes?: readonly Poke[];
    /** Hit or kiss your partner; resolves to an error message, or null. Without it, no ring. */
    onPoke?: (kind: PokeKind) => Promise<string | null>;
    /** These are playing now. */
    onPokesSeen?: (ids: string[]) => void;
    /** Whether someone could see the scene now. Hits and kisses wait until it's true. */
    watching?: () => boolean | Promise<boolean>;
  } = $props();

  const kindOf = (p: Profile | null): Kind | null =>
    p?.avatarId === 'fish' || p?.avatarId === 'turtle' ? p.avatarId : null;
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  let box: HTMLDivElement;
  let cv: HTMLCanvasElement;
  let stage: HTMLDivElement;
  let engine: PoolEngine | null = null;
  let now = $state(new Date());
  let css = $state({ w: 0, h: 0, scale: 1 });
  let labels: LabelPos[] = $state([]);
  let tagSize: Record<string, { w: number; h: number }> = $state({});

  /** Tags in CSS pixels; when two would overlap, the one further right moves up above the other. */
  const tags = $derived.by(() => {
    const placed: { l: LabelPos; x: number; y: number }[] = [];
    for (const l of [...labels].sort((a, b) => a.x - b.x)) {
      const x = l.x * css.scale;
      let y = l.y * css.scale;
      const { w, h } = tagSize[l.id] ?? { w: 0, h: 0 };
      // Check again after each move: a nudged tag can land on another one.
      for (let moved = true, tries = 0; moved && tries < placed.length + 1; tries++) {
        moved = false;
        for (const p of placed) {
          const pw = tagSize[p.l.id]?.w ?? 0;
          const ph = tagSize[p.l.id]?.h ?? 0;
          if (x < p.x + pw + 2 && p.x < x + w + 2 && y > p.y - ph - 2 && y - h < p.y + 2) {
            y = p.y - ph - 2;
            moved = true;
          }
        }
      }
      placed.push({ l, x, y });
    }
    return placed;
  });
  let hot = $state(false);

  // Hits and kisses.
  const meter = new DizzyMeter();
  /** Who is dizzy, and until when. */
  let dizzy: Record<string, number> = $state({});
  /** The ring of actions around your partner, open at this spot (CSS pixels). */
  let ring: { x: number; y: number } | null = $state(null);
  let ringEl: HTMLDivElement | undefined = $state();
  let ringTimer: ReturnType<typeof setTimeout> | undefined;
  /** What just happened to you, or an error. `left` is how long it stays, in seconds. */
  let note: { kind: PokeKind | 'error'; n: number; text: string; left: number } | null =
    $state(null);
  /** Hits and kisses on their way to you that the note doesn't mention yet. */
  const coming: Record<PokeKind, number> = { hit: 0, kiss: 0 };
  const partnerDizzy = $derived(!!partner && partner.userId in dizzy);

  const actors = $derived.by((): SceneActor[] => {
    const out: SceneActor[] = [];
    for (const p of [me, partner]) {
      const kind = kindOf(p);
      if (!p || !kind) continue;
      const mine = p === me;
      out.push({
        id: p.userId,
        kind,
        me: mine,
        ball: kind === 'fish' && p.theme?.fishBall === true,
        asleep: !mine && isAsleep(now, p.timezone, p.sleepStart, p.sleepEnd),
        dizzy: p.userId in dizzy,
        accessory: p.theme?.accessory ?? null,
        design: p.theme?.avatar ?? null,
      });
    }
    return out;
  });

  const tz = $derived(me?.timezone ?? localTz);
  // Bubbles are a choice of whoever is looking at this screen.
  const bubbles = $derived(me?.theme?.bubbles !== false);
  const phase = $derived(phaseAt(now, tz));
  const season = $derived(seasonAt(now, tz, me?.lat ?? null));

  const nameOf = (id: string) =>
    id === me?.userId ? t('scene.you') : (partner?.displayName ?? '');
  const tagText = (l: LabelPos) => {
    const name = nameOf(l.id);
    if (l.state === 'asleep') return t('scene.asleep', { name });
    if (l.state === 'dizzy') return t('scene.dizzy', { name });
    return name;
  };
  const accentById = (id: string) => {
    const a = actors.find((x) => x.id === id);
    return accentFor(a?.kind ?? 'turtle', a?.design);
  };

  const description = $derived(
    [
      t('scene.base'),
      ...actors.map((a) => {
        const name = a.me ? (me?.displayName ?? t('scene.you')) : (partner?.displayName ?? '');
        if (a.asleep) return t('scene.sleeps', { name });
        if (a.kind === 'turtle') return t('scene.walks', { name });
        return t(a.ball ? 'scene.rolls' : 'scene.swims', { name });
      }),
    ].join(' '),
  );

  // Read the state before touching the engine, so this effect tracks it even while the engine
  // is still being created.
  $effect(() => {
    const state = { actors, phase, season, weather, shells, bubbles };
    engine?.setState(state);
  });

  let seenHeartsIn = untrack(() => heartsIn);
  $effect(() => {
    if (heartsIn === seenHeartsIn) return;
    seenHeartsIn = heartsIn;
    if (me && partner) engine?.sendHeart(partner.userId, me.userId);
  });

  function closeRing() {
    clearTimeout(ringTimer);
    ring = null;
    engine?.hold(null);
  }

  function openRing() {
    const l = labels.find((x) => x.id === partner?.userId);
    if (!l || !partner) return;
    // The ring can do what the note offers, and they'd overlap.
    note = null;
    engine?.hold(partner.userId);
    ring = { x: l.cx * css.scale, y: (l.y - 10) * css.scale };
    // Leave it open for a moment, so a few hits in a row are easy.
    clearTimeout(ringTimer);
    ringTimer = setTimeout(closeRing, 8000);
  }

  function setDizzy(id: string, on: boolean) {
    const rest = Object.fromEntries(Object.entries(dizzy).filter(([k]) => k !== id));
    dizzy = on ? { ...rest, [id]: Date.now() + DIZZY_MS } : rest;
  }

  async function poke(kind: PokeKind) {
    if (!me || !partner || !engine || !onPoke) return;
    if (kind === 'hit' && partnerDizzy) return;
    const to = partner.userId;
    // Up on your feet again, if you were dizzy.
    setDizzy(me.userId, false);
    note = null;
    engine.play(kind, me.userId, to, () => undefined);
    if (kind === 'hit' && meter.hit(to, Date.now())) setDizzy(to, true);
    if (kind === 'kiss' || partnerDizzy) closeRing();
    else if (ring) {
      clearTimeout(ringTimer);
      ringTimer = setTimeout(closeRing, 4000);
    }
    const error = await onPoke(kind);
    if (error) note = { kind: 'error', n: 0, text: error, left: 5 };
  }

  /** Say what your partner did, once it lands. Several count up while the note is showing. */
  function tell(kind: PokeKind) {
    const name = partner?.displayName ?? '';
    const n = coming[kind] + (note?.kind === kind ? note.n : 0);
    if (coming[kind] === 0) return;
    coming[kind] = 0;
    const one = kind === 'hit' ? 'poke.hitYou' : 'poke.kissedYou';
    const many = kind === 'hit' ? 'poke.hitYouMany' : 'poke.kissedYouMany';
    note = { kind, n, text: t(n > 1 ? many : one, { name, n }), left: kind === 'hit' ? 12 : 6 };
  }

  let checking = false;
  async function playWaiting() {
    if (checking || decor || !engine || !me || !partner || pokes.length === 0) return;
    checking = true;
    const seen = await watching();
    checking = false;
    if (!seen || decor || !engine || !me || !partner || pokes.length === 0) return;
    const mine = me.userId;
    const theirs = partner.userId;
    const all = pokes;
    onPokesSeen?.(all.map((p) => p.id));
    setDizzy(theirs, false);
    // Several of a kind play once, in the order they first came.
    for (const kind of new Set(all.map((p) => p.kind))) {
      const n = all.filter((p) => p.kind === kind).length;
      coming[kind] += n;
      engine.play(kind, theirs, mine, () => tell(kind));
      if (kind === 'hit' && meter.hit(mine, Date.now(), n)) setDizzy(mine, true);
    }
  }

  $effect(() => {
    if (decor || pokes.length === 0) return;
    untrack(() => void playWaiting());
    // Nobody looking yet: keep checking until there is.
    const timer = setInterval(() => void playWaiting(), 1500);
    return () => clearInterval(timer);
  });

  $effect(() => {
    if (decor) untrack(closeRing);
  });

  // Notes stay until someone has had the window in front of them long enough to read them.
  $effect(() => {
    if (!note && Object.keys(dizzy).length === 0) return;
    const timer = setInterval(() => {
      if (note && document.hasFocus())
        note = note.left > 0.5 ? { ...note, left: note.left - 0.5 } : null;
      for (const [id, until] of Object.entries(dizzy)) if (Date.now() >= until) setDizzy(id, false);
    }, 500);
    return () => clearInterval(timer);
  });

  // The ring opens around your partner: the first button takes the focus, so Enter works.
  $effect(() => {
    if (ring) ringEl?.querySelector('button')?.focus({ preventScroll: true });
  });

  /** A hit or kiss lands: its sound (unless sounds are off or it's quiet hours) and a nudge. */
  function onBeat(kind: PokeKind, from: string) {
    if (from === partner?.userId) tell(kind);
    if (decor) return;
    const prefs = { ...DEFAULT_NOTIFY, ...me?.notifyPrefs };
    const at = new Date();
    const quiet =
      inQuietHours(me?.quietHours ?? DEFAULT_QUIET, at, me?.timezone ?? 'UTC') ||
      isPaused(prefs, at);
    if (prefs.heartSound && !quiet)
      void playEffect(kind === 'hit' ? 'bonk' : 'smooch', prefs.volume);
    if (kind === 'hit' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const px = css.scale;
      stage.animate(
        [0, -1, 1, -1, 0].map((d, i) => ({
          transform: `translate(${d * px}px, ${(i % 2) * px}px)`,
        })),
        { duration: 180, easing: 'steps(5)' },
      );
    }
  }

  /** Pick a whole number of device pixels per art pixel, so the art stays crisp at any scaling. */
  function fit() {
    if (!engine || !box) return;
    const w = box.clientWidth;
    const h = box.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    const tall = h > w * 1.2;
    const per = Math.max(2, Math.round((w * dpr) / (tall ? 120 : 300)));
    const W = Math.max(1, Math.floor((w * dpr) / per));
    const H = Math.max(1, Math.floor((h * dpr) / per));
    engine.resize(W, H);
    css = { w: (W * per) / dpr, h: (H * per) / dpr, scale: per / dpr };
  }

  function artPoint(e: MouseEvent): [number, number] {
    const r = cv.getBoundingClientRect();
    const { W, H } = engine?.size ?? { W: 1, H: 1 };
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  }

  function sendHeart() {
    if (!me || !partner || !engine) return;
    engine.sendHeart(me.userId, partner.userId);
    onHeart?.();
  }

  function onClick(e: MouseEvent) {
    const hit = engine?.actorAt(...artPoint(e));
    if (ring || !hit) closeRing();
    else if (hit.me) sendHeart();
    else if (onPoke) openRing();
  }

  onMount(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    engine = new PoolEngine(cv, {
      reducedMotion: motion.matches,
      onLabels: (l) => (labels = l),
      onBeat,
    });
    const onMotion = () => engine?.setReducedMotion(motion.matches);
    motion.addEventListener('change', onMotion);
    engine.setState({ actors, phase, season, weather, shells, bubbles });
    fit();
    engine.start();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    const minute = setInterval(() => (now = new Date()), 60_000);
    return () => {
      motion.removeEventListener('change', onMotion);
      ro.disconnect();
      clearInterval(minute);
      clearTimeout(ringTimer);
      engine?.stop();
      engine = null;
    };
  });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && ring && closeRing()} />

<div class="scene" class:decor bind:this={box}>
  {#if !decor}<p class="sr-only">{description}</p>{/if}
  <div class="stage" bind:this={stage} style:width="{css.w}px" style:height="{css.h}px">
    <canvas
      aria-hidden="true"
      bind:this={cv}
      class:hot
      onclick={onClick}
      onmousemove={(e) => {
        const over = engine?.actorAt(...artPoint(e));
        hot = !!over && (over.me || !!onPoke);
      }}
      onmouseleave={() => (hot = false)}
    ></canvas>
    {#each decor ? [] : tags as { l, x, y } (l.id)}
      <span
        class="tag small"
        aria-hidden="true"
        bind:offsetWidth={
          () => tagSize[l.id]?.w ?? 0, (w) => (tagSize[l.id] = { w, h: tagSize[l.id]?.h ?? 0 })
        }
        bind:offsetHeight={
          () => tagSize[l.id]?.h ?? 0, (h) => (tagSize[l.id] = { w: tagSize[l.id]?.w ?? 0, h })
        }
        style:left="{x}px"
        style:top="{y}px"
        style:--c={accentById(l.id).s}
      >
        {tagText(l)}
      </span>
    {/each}
    {#if ring && partner && !decor}
      <div
        class="glass ring"
        role="group"
        aria-label={t('poke.ring', { name: partner.displayName })}
        bind:this={ringEl}
        style:left="clamp(calc(50 * var(--P)), {ring.x}px, calc(100% - 50 * var(--P)))"
        style:top="{ring.y}px"
      >
        <button type="button" disabled={partnerDizzy} onclick={() => poke('hit')}>
          <Icon name="hit" />
          <span class="small">{t(partnerDizzy ? 'poke.dizzy' : 'poke.hit')}</span>
        </button>
        <button type="button" onclick={() => poke('kiss')}>
          <Icon name="kiss" />
          <span class="small">{t('poke.kiss')}</span>
        </button>
      </div>
    {/if}
  </div>
  {#if me && partner && !decor}
    <button class="sr-only" onclick={sendHeart}>{t('scene.heart')}</button>
    {#if onPoke}
      <button class="sr-only" onclick={() => poke('hit')}>
        {t('poke.hitName', { name: partner.displayName })}
      </button>
      <button class="sr-only" onclick={() => poke('kiss')}>
        {t('poke.kissName', { name: partner.displayName })}
      </button>
    {/if}
  {/if}
  <div class="note" role="status">
    {#if note && !decor}
      <div class="glass told">
        <span class:error={note.kind === 'error'}>{note.text}</span>
        {#if note.kind === 'hit' && !partnerDizzy}
          <button type="button" class="primary" onclick={() => poke('hit')}>
            {t('poke.back')}
          </button>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .scene {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    min-height: 160px;
    overflow: hidden;
    background: var(--page);
  }
  .decor canvas {
    pointer-events: none;
  }
  .stage {
    position: relative;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
  }
  canvas.hot {
    cursor: pointer;
  }
  .tag {
    position: absolute;
    transform: translateY(-100%);
    padding: 0 calc(3 * var(--P));
    white-space: nowrap;
    color: #fff;
    background: var(--c);
    pointer-events: none;
  }
  .ring {
    position: absolute;
    z-index: 2;
    display: flex;
    gap: calc(4 * var(--P));
    transform: translate(-50%, -100%);
    animation: open 0.12s steps(3) both;
  }
  .ring button {
    display: grid;
    justify-items: center;
    gap: calc(1 * var(--P));
    white-space: nowrap;
  }
  @keyframes open {
    from {
      opacity: 0;
      transform: translate(-50%, -80%);
    }
  }
  .note {
    position: absolute;
    top: 27%;
    left: 50%;
    z-index: 3;
    width: max-content;
    max-width: calc(100% - 2 * var(--space-2));
    transform: translateX(-50%);
  }
  .told {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
  }
  @media (prefers-reduced-motion: reduce) {
    .ring {
      animation: none;
    }
  }
</style>
