<script lang="ts">
  // "118/120" under a text box, shown only near the limit, so a maxlength never stops typing
  // without a word.
  let {
    value,
    max,
    near = 20,
  }: { value: string | undefined; max: number; near?: number } = $props();
  const n = $derived(value?.length ?? 0);
</script>

{#if n >= max - near}
  <span class="count small" class:full={n >= max} aria-live="polite">{n}/{max}</span>
{/if}

<style>
  .count {
    justify-self: end;
    align-self: end;
    margin-left: auto;
    color: var(--ink-soft);
  }
  .full {
    color: var(--danger-ink);
  }
</style>
