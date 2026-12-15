<script lang="ts">
  // Applies the pixel look to the page: colours follow the time of day where you are, buttons
  // follow your character, and tags follow your partner's. Renders nothing.
  import type { Profile } from '@tidepool/core';
  import { applyLook, lookVars, pixelSize } from '../look/look.ts';
  import { phaseAt } from '../scene/time.ts';

  let { me, partner }: { me: Profile | null; partner: Profile | null } = $props();

  const kind = (p: Profile | null, fallback: 'fish' | 'turtle') =>
    p?.avatarId === 'fish' || p?.avatarId === 'turtle' ? p.avatarId : fallback;

  let now = $state(new Date());
  $effect(() => {
    const t = setInterval(() => (now = new Date()), 60_000);
    return () => clearInterval(t);
  });

  // Keep the art pixel on whole screen pixels, also when the window moves to another display.
  let dpr = $state(window.devicePixelRatio || 1);
  $effect(() => {
    const mq = matchMedia(`(resolution: ${dpr}dppx)`);
    const update = () => (dpr = window.devicePixelRatio || 1);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  });
  $effect(() => {
    document.documentElement.style.setProperty('--P', `${pixelSize(dpr, 1)}px`);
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
    );
    applyLook(document.documentElement, vars);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', vars['--page'] ?? '');
  });
</script>
