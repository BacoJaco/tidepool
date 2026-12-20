<script lang="ts">
  import type { Profile } from '@tidepool/core';
  import { t } from '@tidepool/core/i18n';
  import { onMount, untrack } from 'svelte';
  import { PoolEngine, type LabelPos, type SceneActor } from '../scene/engine.ts';
  import { accentFor, type Kind } from '../scene/sprites.ts';
  import { isAsleep, phaseAt, seasonAt, type Weather } from '../scene/time.ts';

  let {
    me,
    partner,
    weather = 'clear',
    shells = 0,
    decor = false,
    onHeart,
    heartsIn = 0,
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
  } = $props();

  const kindOf = (p: Profile | null): Kind | null =>
    p?.avatarId === 'fish' || p?.avatarId === 'turtle' ? p.avatarId : null;
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  let box: HTMLDivElement;
  let cv: HTMLCanvasElement;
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
    if (l.state === 'hiding') return t('scene.hiding', { name });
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
    if (!hit) return;
    if (hit.me) sendHeart();
    else engine?.poke(hit.id);
  }

  onMount(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    engine = new PoolEngine(cv, { reducedMotion: motion.matches, onLabels: (l) => (labels = l) });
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
      engine?.stop();
      engine = null;
    };
  });
</script>

<div class="scene" class:decor bind:this={box}>
  {#if !decor}<p class="sr-only">{description}</p>{/if}
  <div class="stage" style:width="{css.w}px" style:height="{css.h}px">
    <canvas
      aria-hidden="true"
      bind:this={cv}
      class:hot
      onclick={onClick}
      onmousemove={(e) => (hot = !!engine?.actorAt(...artPoint(e)))}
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
  </div>
  {#if me && partner && !decor}
    <button class="sr-only" onclick={sendHeart}>{t('scene.heart')}</button>
  {/if}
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
</style>
