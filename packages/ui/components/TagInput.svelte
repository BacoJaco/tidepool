<script lang="ts">
  // Tags as chips: type and press Enter (or a comma) to add, click a suggestion, × to remove.
  import { cleanTag, MAX_TAGS, SUGGESTED_TAGS } from '@tidepool/core';
  import { t } from '@tidepool/core/i18n';

  let { tags = $bindable([]), id }: { tags: string[]; id: string } = $props();

  let typed = $state('');
  const full = $derived(tags.length >= MAX_TAGS);
  const suggestions = $derived(SUGGESTED_TAGS.filter((s) => !tags.includes(s)));

  function add(raw: string) {
    const tag = cleanTag(raw);
    if (tag && !tags.includes(tag) && tags.length < MAX_TAGS) tags = [...tags, tag];
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(typed);
      typed = '';
    } else if (e.key === 'Backspace' && !typed && tags.length) {
      tags = tags.slice(0, -1);
    }
  }
</script>

<div class="tags stack">
  <div class="row">
    {#each tags as tag (tag)}
      <span class="chip small">
        #{tag}
        <button
          type="button"
          class="x"
          aria-label={t('book.form.removeTag', { tag })}
          onclick={() => (tags = tags.filter((x) => x !== tag))}
        >
          ×
        </button>
      </span>
    {/each}
  </div>
  <input
    {id}
    bind:value={typed}
    onkeydown={onKey}
    onblur={() => {
      if (typed) add(typed);
      typed = '';
    }}
    disabled={full}
    placeholder={full ? t('book.form.tagsFull') : t('book.form.tagHint')}
    autocomplete="off"
    maxlength="40"
  />
  {#if !full && suggestions.length}
    <div class="row">
      {#each suggestions as s (s)}
        <button type="button" class="suggest small" onclick={() => add(s)}>+ {s}</button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .tags {
    gap: calc(3 * var(--P));
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: calc(3 * var(--P));
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: calc(2 * var(--P));
    padding: 0 calc(4 * var(--P));
    color: var(--accent-strong);
    border: var(--P) solid var(--accent);
  }
  .x,
  .suggest {
    min-height: 0;
    padding: 0 calc(3 * var(--P));
    border: none;
    border-image: none;
    background: none;
    color: inherit;
    font: inherit;
  }
  .suggest {
    color: var(--ink-soft);
    border: var(--P) dashed var(--rule);
  }
</style>
