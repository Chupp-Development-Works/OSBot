import events from './events.js';
import starts from './starts.js';
import logic from './logic.js';
import manage from './manage.js';
import messages from './messages.js';
import server from './server.js';
import voice from './voice.js';

export const BLOCKS = new Map([...starts, ...events, ...messages, ...server, ...voice, ...manage, ...logic].map((b) => {
  // Everything that can fail gets an "error" port, so a flow can handle it.
  const ports = b.kind === 'trigger' ? ['next'] : b.ports ?? ['next'];
  return [b.type, { intents: [], ...b, ports, canFail: b.kind !== 'trigger' }];
}));

/** What the editor needs. Adding a block to a file above is enough to show it. */
export const catalog = [...BLOCKS.values()].map(({ run, accepts, map, ...rest }) => rest);
