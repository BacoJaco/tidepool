// Popup entry. Thin view: talks ONLY to the host over the message bus (§6.3), never to Supabase.
import '@tidepool/ui/tokens/base.css';
import '@tidepool/ui/tokens/fish.css';
import '@tidepool/ui/tokens/turtle.css';
import { mount } from 'svelte';
import Popup from './Popup.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('#app missing');

export default mount(Popup, { target });
