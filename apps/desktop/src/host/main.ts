// Host (main window) entry. In phase 2 this boots SyncService; it is the only webview
// that ever talks to Supabase (§4).
import '@tidepool/ui/tokens/base.css';
import '@tidepool/ui/tokens/fish.css';
import '@tidepool/ui/tokens/turtle.css';
import { mount } from 'svelte';
import Host from './Host.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('#app missing');

export default mount(Host, { target });
