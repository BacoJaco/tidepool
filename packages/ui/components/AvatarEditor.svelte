<script lang="ts">
  // Make your character your own: recolour its parts, paint pixels on it, pick something to wear,
  // and keep up to five looks to switch between. Changes save a moment after you stop.
  import {
    ACCESSORIES,
    AVATAR_PARTS,
    DEFAULT_THEME,
    isPlain,
    isUnlocked,
    keepsakes,
    MAX_SAVED,
    paintKey,
    t,
    type AccessoryId,
    type AvatarDesign,
    type AvatarPart,
    type CharacterKind,
    type MessageKey,
    type ProfileTheme,
    type SavedLook,
    type SyncService,
    type SyncState,
  } from '@tidepool/core';
  import { onDestroy, untrack } from 'svelte';
  import { sprite } from '../scene/sprites.ts';
  import { ctx2d } from '../scene/util.ts';
  import { drawWear } from '../scene/wear.ts';

  let { sync, app, kind }: { sync: SyncService; app: SyncState; kind: CharacterKind } = $props();

  const PAINT = [
    '#2a1838',
    '#ffffff',
    '#ff5a6e',
    '#ffa040',
    '#ffd23f',
    '#7ad85a',
    '#3fb8a8',
    '#4a8cff',
    '#8a66ff',
    '#ff8ac8',
    '#8a5a3a',
    '#9aa0b0',
  ];
  const PRESET: Record<AvatarPart, readonly string[]> = {
    body: [
      '#e0709a',
      '#ff8a5a',
      '#f2c94c',
      '#6cc070',
      '#4fb0c8',
      '#5a7ce0',
      '#8a66e0',
      '#c060c0',
      '#8a8a9a',
    ],
    shell: [
      '#6c54c8',
      '#3e8ad8',
      '#3fa88a',
      '#7a9a3a',
      '#c8963a',
      '#c8503a',
      '#d0609a',
      '#5a5a6a',
      '#8a6a4a',
    ],
    skin: [
      '#58b086',
      '#7ac860',
      '#e0b860',
      '#f0a080',
      '#80b8e0',
      '#b090e0',
      '#e080a8',
      '#a0a0a8',
      '#c8b090',
    ],
  };
  /** Canvas pixels per sprite pixel, and art pixels per sprite pixel on screen. */
  const RES = 8;
  const SHOW = untrack(() => (kind === 'fish' ? 7 : 6));

  const blank = (): AvatarDesign => ({ kind, colours: {}, paint: {} });
  let draft: AvatarDesign = $state.raw(
    untrack(() => {
      const d = app.me?.theme?.avatar;
      return d && d.kind === kind ? d : blank();
    }),
  );
  const TOOLS = ['pen', 'erase'] as const;
  let tool: (typeof TOOLS)[number] = $state('pen');
  let pen = $state('#ffd23f');
  let status: 'idle' | 'saving' | 'saved' = $state('idle');
  let error = $state('');

  const wearing = $derived(app.me?.theme?.accessory ?? null);
  const saved = $derived(app.me?.theme?.saved ?? DEFAULT_THEME.saved);
  const count = $derived(keepsakes(app));
  const kindName = (k: CharacterKind) => t(`avatar.kind.${k}` as MessageKey);
  const partName = (p: AvatarPart) => t(`avatar.part.${p}` as MessageKey);
  const wearName = (id: AccessoryId | null) => t(`look.wear.${id ?? 'none'}` as MessageKey);

  // ---- saving: one save at a time, the latest draft a moment after the last change ----
  let timer: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();

  function queue(patch: Partial<ProfileTheme>): Promise<void> {
    status = 'saving';
    error = '';
    chain = chain.then(async () => {
      const res = await sync.saveTheme(patch);
      if (res.ok) status = 'saved';
      else {
        status = 'idle';
        error = res.error.message;
      }
    });
    return chain;
  }

  /** Save the draft now, with anything else that should go along with it. */
  function flush(extra: Partial<ProfileTheme> = {}): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    return queue({ avatar: isPlain(draft) ? null : draft, ...extra });
  }

  function change(next: AvatarDesign) {
    draft = next;
    status = 'idle';
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), 700);
  }

  onDestroy(() => {
    if (timer) void flush();
  });

  // ---- the drawing grid ----
  let cv: HTMLCanvasElement | undefined = $state();
  let focused = $state(false);
  let cursor = $state<[number, number]>(untrack(() => (kind === 'fish' ? [11, 7] : [11, 8])));
  let down = false;
  let erasing = false;

  /** Which pixels are the character (paint only goes there). Same shape whatever the colours. */
  const mask = $derived.by(() => {
    const s = sprite(kind, 0, 'open', false, { kind, colours: {}, paint: {} });
    return { w: s.width, h: s.height, a: ctx2d(s).getImageData(0, 0, s.width, s.height).data };
  });
  const onBody = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < mask.w && y < mask.h && mask.a[(y * mask.w + x) * 4 + 3]! > 0;

  $effect(() => {
    if (!cv) return;
    const s = sprite(kind, 0, 'open', false, draft);
    cv.width = s.width * RES;
    cv.height = s.height * RES;
    const g = ctx2d(cv);
    for (let y = 0; y < s.height; y++)
      for (let x = 0; x < s.width; x++) {
        g.fillStyle = (x + y) % 2 ? '#efe9f5' : '#e2dbec';
        g.fillRect(x * RES, y * RES, RES, RES);
      }
    g.drawImage(s, 0, 0, s.width * RES, s.height * RES);
    if (focused) {
      const [x, y] = cursor;
      g.lineWidth = 2;
      g.strokeStyle = '#ffffff';
      g.strokeRect(x * RES + 1, y * RES + 1, RES - 2, RES - 2);
      g.strokeStyle = '#241634';
      g.strokeRect(x * RES - 1, y * RES - 1, RES + 2, RES + 2);
    }
  });

  function put(x: number, y: number, erase: boolean) {
    const key = onBody(x, y) ? paintKey(x, y) : null;
    if (!key) return;
    const paint = { ...draft.paint };
    if (erase) {
      if (!(key in paint)) return;
      delete paint[key];
    } else {
      if (paint[key] === pen) return;
      paint[key] = pen;
    }
    change({ ...draft, paint });
  }

  function pixelAt(e: PointerEvent): [number, number] {
    const r = cv!.getBoundingClientRect();
    return [
      Math.floor(((e.clientX - r.left) / r.width) * mask.w),
      Math.floor(((e.clientY - r.top) / r.height) * mask.h),
    ];
  }

  function onDown(e: PointerEvent) {
    e.preventDefault();
    cv?.setPointerCapture(e.pointerId);
    down = true;
    erasing = e.button === 2 || tool === 'erase';
    const [x, y] = pixelAt(e);
    cursor = [Math.max(0, Math.min(mask.w - 1, x)), Math.max(0, Math.min(mask.h - 1, y))];
    put(x, y, erasing);
  }

  function onMove(e: PointerEvent) {
    if (!down) return;
    const [x, y] = pixelAt(e);
    put(x, y, erasing);
  }

  function onKey(e: KeyboardEvent) {
    const [x, y] = cursor;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const m = moves[e.key];
    if (m) {
      cursor = [
        Math.max(0, Math.min(mask.w - 1, x + m[0])),
        Math.max(0, Math.min(mask.h - 1, y + m[1])),
      ];
    } else if (e.key === ' ' || e.key === 'Enter') put(x, y, tool === 'erase');
    else if (e.key === 'Delete' || e.key === 'Backspace') put(x, y, true);
    else return;
    e.preventDefault();
  }

  const setColour = (part: AvatarPart, c: string) =>
    change({ ...draft, colours: { ...draft.colours, [part]: c.toLowerCase() } });

  // ---- saved looks ----
  let slot = $state(0);
  let confirm: 'replace' | 'empty' | null = $state(null);
  const picked = $derived(saved[slot] ?? null);

  function pick(i: number) {
    slot = i;
    confirm = null;
  }

  async function wearLook() {
    const l = picked;
    if (!l || l.kind !== kind) return;
    clearTimeout(timer);
    timer = undefined;
    draft = { kind: l.kind, colours: l.colours, paint: l.paint };
    await queue({ avatar: isPlain(draft) ? null : draft, accessory: l.accessory });
  }

  async function saveLook() {
    if (picked && confirm !== 'replace') return void (confirm = 'replace');
    confirm = null;
    const next = [...saved];
    next[slot] = { ...draft, accessory: wearing };
    await flush({ saved: next });
  }

  async function emptyLook() {
    if (confirm !== 'empty') return void (confirm = 'empty');
    confirm = null;
    const next = [...saved];
    next[slot] = null;
    await flush({ saved: next });
  }

  async function wear(id: AccessoryId | null) {
    await flush({ accessory: id });
  }

  /** Draw a saved look (with what it wears) into a small canvas. */
  function thumb(node: HTMLCanvasElement, look: SavedLook | null) {
    const draw = (l: SavedLook | null) => {
      const g = ctx2d(node);
      g.clearRect(0, 0, node.width, node.height);
      if (!l) return;
      const s = sprite(l.kind, 0, 'happy', false, l);
      const x0 = Math.round((node.width - s.width) / 2);
      const y0 = node.height - s.height - 1;
      g.drawImage(s, x0, y0);
      if (l.accessory) drawWear(g, l.accessory, l.kind, 0, false, x0, y0, s.width, false);
    };
    draw(look);
    return { update: draw };
  }
</script>

<section class="stack" aria-labelledby="avatar-h">
  <h2 id="avatar-h" class="sr-only">{t('settings.character')}</h2>

  <div class="editor">
    <!-- A drawing surface with its own keys is what role="application" is for. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      class="grid"
      tabindex="0"
      role="application"
      aria-label={t('avatar.editor', { kind: kindName(kind) })}
      onkeydown={onKey}
      onfocus={() => (focused = true)}
      onblur={() => (focused = false)}
    >
      <canvas
        bind:this={cv}
        style:width="calc({mask.w * SHOW} * var(--P))"
        style:height="calc({mask.h * SHOW} * var(--P))"
        onpointerdown={onDown}
        onpointermove={onMove}
        onpointerup={() => (down = false)}
        onpointercancel={() => (down = false)}
        oncontextmenu={(e) => e.preventDefault()}
      ></canvas>
    </div>
    <div class="side">
      <div class="row" role="radiogroup" aria-label={`${t('avatar.draw')} / ${t('avatar.erase')}`}>
        {#each TOOLS as k (k)}
          <button
            role="radio"
            aria-checked={tool === k}
            class:primary={tool === k}
            onclick={() => (tool = k)}
          >
            {k === 'pen' ? t('avatar.draw') : t('avatar.erase')}
          </button>
        {/each}
      </div>
      <div class="swatches" role="radiogroup" aria-label={t('avatar.paint')}>
        {#each PAINT as c (c)}
          <button
            class="sq"
            role="radio"
            aria-checked={pen === c}
            aria-label={t('avatar.swatch', { name: t('avatar.paint'), colour: c })}
            style:--c={c}
            onclick={() => {
              pen = c;
              tool = 'pen';
            }}
          ></button>
        {/each}
        <label
          class="sq any"
          class:on={!PAINT.includes(pen)}
          style:--c={pen}
          title={t('avatar.anyColour')}
        >
          <input
            type="color"
            value={pen}
            aria-label={`${t('avatar.paint')}: ${t('avatar.anyColour')}`}
            oninput={(e) => {
              pen = e.currentTarget.value;
              tool = 'pen';
            }}
          />
        </label>
      </div>
    </div>
  </div>

  {#each AVATAR_PARTS[kind] as part (part)}
    {@const now = draft.colours[part] ?? PRESET[part][0]!}
    <div class="part">
      <p class="group" id="part-{part}">{partName(part)}</p>
      <div class="swatches" role="radiogroup" aria-labelledby="part-{part}">
        {#each PRESET[part] as c (c)}
          <button
            class="sq"
            role="radio"
            aria-checked={now === c}
            aria-label={t('avatar.swatch', { name: partName(part), colour: c })}
            style:--c={c}
            onclick={() => setColour(part, c)}
          ></button>
        {/each}
        <label
          class="sq any"
          class:on={!PRESET[part].includes(now)}
          style:--c={now}
          title={t('avatar.anyColour')}
        >
          <input
            type="color"
            value={now}
            aria-label={`${partName(part)}: ${t('avatar.anyColour')}`}
            oninput={(e) => setColour(part, e.currentTarget.value)}
          />
        </label>
      </div>
    </div>
  {/each}

  <p class="muted small">{t('avatar.hint')}</p>
  <div class="row">
    <button
      onclick={() => change({ ...draft, paint: {} })}
      disabled={!Object.keys(draft.paint).length}
    >
      {t('avatar.clear')}
    </button>
    <button onclick={() => change(blank())} disabled={isPlain(draft)}>{t('avatar.reset')}</button>
    <span class="muted small status" aria-live="polite">
      {status === 'saving' ? t('avatar.saving') : status === 'saved' ? t('avatar.saved') : ''}
    </span>
  </div>

  <p class="group" id="looks-h">{t('avatar.looks')}</p>
  <div class="slots" role="radiogroup" aria-labelledby="looks-h" aria-describedby="looks-hint">
    {#each saved as look, i (i)}
      <button
        class="slot"
        role="radio"
        aria-checked={slot === i}
        class:primary={slot === i}
        aria-label={!look
          ? t('avatar.slotEmpty', { n: i + 1 })
          : look.kind === kind
            ? t('avatar.slot', { n: i + 1 })
            : t('avatar.slotOther', { n: i + 1, kind: kindName(look.kind) })}
        onclick={() => pick(i)}
      >
        <canvas width="30" height="27" use:thumb={look}></canvas>
        <span class="n small" aria-hidden="true">{i + 1}</span>
      </button>
    {/each}
  </div>
  <div class="row">
    <button onclick={wearLook} disabled={!picked || picked.kind !== kind}>
      {t('avatar.wearLook')}
    </button>
    <button class:primary={confirm === 'replace'} onclick={saveLook}>
      {confirm === 'replace' ? t('avatar.replaceLook') : t('avatar.saveLook')}
    </button>
    <button class:danger={confirm === 'empty'} onclick={emptyLook} disabled={!picked}>
      {confirm === 'empty' ? t('avatar.emptyConfirm') : t('avatar.emptyLook')}
    </button>
  </div>
  <p class="muted small" id="looks-hint">
    {picked && picked.kind !== kind
      ? t('avatar.otherKind', { kind: kindName(picked.kind) })
      : t('avatar.looksHint', { max: MAX_SAVED })}
  </p>

  <p class="group" id="look-wear">{t('look.wear')}</p>
  <div class="row" role="radiogroup" aria-labelledby="look-wear" aria-describedby="wear-hint">
    <button
      role="radio"
      aria-checked={wearing === null}
      class:primary={wearing === null}
      onclick={() => wear(null)}
    >
      {wearName(null)}
    </button>
    {#each ACCESSORIES as a (a.id)}
      {@const open = isUnlocked(a.id, count)}
      <button
        role="radio"
        aria-checked={wearing === a.id}
        class:primary={wearing === a.id}
        aria-disabled={!open}
        aria-label={open ? undefined : t('look.locked', { name: wearName(a.id), count: a.at })}
        title={open ? undefined : t('look.locked', { name: wearName(a.id), count: a.at })}
        class:locked={!open}
        onclick={() => open && wear(a.id)}
      >
        {wearName(a.id)}{#if !open}<span class="need" aria-hidden="true">{a.at}</span>{/if}
      </button>
    {/each}
  </div>
  <p class="muted small" id="wear-hint">{t('look.keepsakes', { count })}</p>

  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  p {
    margin: 0;
  }
  .editor {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: flex-start;
  }
  .grid {
    flex: none;
    box-shadow: 0 0 0 var(--P) var(--rule);
  }
  .grid canvas {
    display: block;
    cursor: crosshair;
    touch-action: none;
    image-rendering: pixelated;
  }
  .grid:focus-visible {
    outline: var(--P) solid var(--accent-strong);
    outline-offset: calc(2 * var(--P));
  }
  .side {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    flex: 1;
    min-width: calc(90 * var(--P));
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: calc(3 * var(--P));
  }
  .sq {
    position: relative;
    width: max(24px, calc(12 * var(--P)));
    height: max(24px, calc(12 * var(--P)));
    min-height: 0;
    padding: 0;
    border: 0;
    border-image: none;
    background: var(--c);
    box-shadow: inset 0 0 0 var(--P) rgba(20, 10, 24, 0.45);
    cursor: pointer;
  }
  .sq[aria-checked='true'],
  .sq.on {
    outline: var(--P) solid var(--ink);
    outline-offset: var(--P);
  }
  .sq:focus-visible,
  .sq:has(input:focus-visible) {
    outline: var(--P) solid var(--accent-strong);
    outline-offset: var(--P);
  }
  .sq.any {
    box-shadow:
      inset 0 0 0 var(--P) rgba(20, 10, 24, 0.45),
      inset 0 0 0 calc(3 * var(--P)) #fff;
  }
  .sq.any input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    min-height: 0;
    opacity: 0;
    cursor: pointer;
    padding: 0;
    border: 0;
  }
  .part {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .group {
    font-family: var(--font-small);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    color: var(--ink-soft);
    text-transform: uppercase;
    letter-spacing: var(--P);
  }
  .status {
    margin-left: auto;
  }
  /* Five across, shrinking to fit a phone. */
  .slots {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: var(--space-1);
    max-width: calc(5 * 68 * var(--P));
  }
  .slot {
    position: relative;
    min-width: 0;
    padding: var(--P);
    display: grid;
    place-items: center;
  }
  .slot canvas {
    display: block;
    width: 100%;
    max-width: calc(60 * var(--P));
    height: auto;
    aspect-ratio: 30 / 27;
    image-rendering: pixelated;
  }
  .slot .n {
    position: absolute;
    left: calc(4 * var(--P));
    top: calc(2 * var(--P));
    font-family: var(--font-small);
  }
  .locked {
    opacity: 0.6;
    cursor: not-allowed;
  }
  .need {
    margin-left: var(--space-1);
    font-family: var(--font-small);
    font-size: var(--fs-small);
  }
</style>
