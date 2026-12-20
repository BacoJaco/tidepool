<script lang="ts">
  // Applies the pixel look to the page: colours follow the time of day where you are, buttons
  // follow your character, and tags follow your partner's. Renders nothing.
  import type { Profile } from '@tidepool/core';
  import { applyLook, lookVars, pixelSize } from '../look/look.ts';
  import { readZoom, saveZoom, SETUP_BOOST, zoomFor } from '../look/zoom.ts';
  import { phaseAt } from '../scene/time.ts';

  let {
    me,
    partner,
    size = 1.25,
    setup = false,
    zoomKeys = false,
    fit,
    onZoom,
  }: {
    me: Profile | null;
    partner: Profile | null;
    /** CSS pixels per art pixel at normal zoom. */
    size?: number;
    /** On the sign-in and setup screens, which are drawn larger. */
    setup?: boolean;
    /** Let Ctrl and +/−/0 change the size (the desktop window). */
    zoomKeys?: boolean;
    /** The least the window must show, in art pixels across and down. */
    fit?: readonly [number, number];
    onZoom?: (zoom: number) => void;
  } = $props();

  const kind = (p: Profile | null, fallback: 'fish' | 'turtle') =>
    p?.avatarId === 'fish' || p?.avatarId === 'turtle' ? p.avatarId : fallback;

  let now = $state(new Date());
  $effect(() => {
    const t = setInterval(() => (now = new Date()), 60_000);
    return () => clearInterval(t);
  });

  let zoom = $state(readZoom());
  let win = $state({ w: window.innerWidth, h: window.innerHeight });
  $effect(() => onZoom?.(zoom));

  function onKey(e: KeyboardEvent) {
    const next = zoomKeys ? zoomFor(e, zoom) : null;
    if (next === null) return;
    e.preventDefault();
    zoom = next;
    saveZoom(next);
  }

  // Follow the display scaling, also when the window moves to another display.
  let dpr = $state(window.devicePixelRatio || 1);
  $effect(() => {
    const mq = matchMedia(`(resolution: ${dpr}dppx)`);
    const update = () => (dpr = window.devicePixelRatio || 1);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  });
  $effect(() => {
    document.documentElement.style.setProperty(
      '--P',
      `${pixelSize(dpr, size * zoom * (setup ? SETUP_BOOST : 1), win.w, win.h, fit)}px`,
    );
  });

  $effect(() => {
    const tz = me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    const mine = kind(me, 'turtle');
    // Panels follow the time of day unless you chose to keep them light or dark.
    const ui = me?.theme?.ui ?? 'auto';
    const scene = phaseAt(now, tz);
    const vars = lookVars(
      ui === 'light' ? 'day' : ui === 'dark' ? 'night' : scene,
      mine,
      kind(partner, mine === 'fish' ? 'turtle' : 'fish'),
      scene,
      { me: me?.theme?.avatar ?? null, partner: partner?.theme?.avatar ?? null },
    );
    applyLook(document.documentElement, vars);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', vars['--page'] ?? '');
  });
</script>

<!-- Another window of the app (the main one, for the popup) may have changed the zoom. -->
<svelte:window
  onkeydown={onKey}
  onresize={() => (win = { w: window.innerWidth, h: window.innerHeight })}
  onstorage={() => (zoom = readZoom())}
  onfocus={() => (zoom = readZoom())}
/>
