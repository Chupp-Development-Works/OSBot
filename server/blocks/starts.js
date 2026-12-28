// Start blocks that are not plain gateway events: commands, components, timers, functions.
const PERMS = ['everyone', 'ManageMessages', 'ManageChannels', 'ManageRoles', 'ManageGuild', 'KickMembers', 'BanMembers', 'ModerateMembers', 'Administrator'];
export const OPTION_TYPES = { text: 3, 'whole number': 4, 'yes/no': 5, user: 6, channel: 7, role: 8, mentionable: 9, number: 10, file: 11 };
const base = ['user', 'member', 'channel', 'server', 'locale'];
const access = [
  { key: 'permission', label: 'Who can use it', kind: 'select', options: PERMS, default: 'everyone' },
  { key: 'dms', label: 'Also works in DMs', kind: 'bool', default: false },
];
const customId = { key: 'id', label: 'ID', kind: 'text', required: true, raw: true, help: 'Must match the ID on the block that sends it. End with * to match a prefix; the rest arrives as {{extra}}.' };
const t = (type, title, category, fields, gives, more = {}) => ({ type, kind: 'trigger', title, category, fields, gives, intents: [], ...more });

export default [
  t('start.command', 'Slash command', 'Commands', [
    { key: 'name', label: 'Command', kind: 'text', required: true, raw: true, help: 'Lower case. Use spaces for subcommands: "ticket close".' },
    { key: 'description', label: 'Description', kind: 'text', default: 'No description yet', raw: true },
    { key: 'options', label: 'Options', kind: 'list', raw: true, item: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'type', label: 'Type', kind: 'select', options: Object.keys(OPTION_TYPES), default: 'text' },
      { key: 'description', label: 'Description', kind: 'text' },
      { key: 'required', label: 'Required', kind: 'bool' },
      { key: 'choices', label: 'Choices, separated by commas', kind: 'text' },
      { key: 'min', label: 'Minimum', kind: 'number' }, { key: 'max', label: 'Maximum', kind: 'number' },
      { key: 'autocomplete', label: 'Suggest while typing', kind: 'bool' }] },
    ...access, { key: 'nsfw', label: 'Age-restricted', kind: 'bool', default: false },
  ], ['options', ...base]),
  t('start.userMenu', 'Right-click a user', 'Commands', [{ key: 'name', label: 'Menu label', kind: 'text', required: true, raw: true }, ...access], ['target', ...base]),
  t('start.messageMenu', 'Right-click a message', 'Commands', [{ key: 'name', label: 'Menu label', kind: 'text', required: true, raw: true }, ...access], ['message', ...base]),
  t('start.autocomplete', 'Option is being typed', 'Commands', [{ key: 'command', label: 'Command', kind: 'text', required: true, raw: true }, { key: 'option', label: 'Option', kind: 'text', required: true, raw: true }], ['typed', 'options', ...base]),
  t('start.button', 'Button clicked', 'Commands', [customId], ['extra', 'custom_id', 'message', ...base]),
  t('start.select', 'Menu choice made', 'Commands', [customId], ['values', 'extra', 'custom_id', 'message', ...base]),
  t('start.modal', 'Form submitted', 'Commands', [customId], ['fields', 'extra', 'custom_id', 'message', ...base]),
  t('start.schedule', 'On a schedule', 'Timers', [
    { key: 'mode', label: 'Runs', kind: 'select', options: ['every', 'at set times'], default: 'every' },
    { key: 'every', label: 'Every how many minutes', kind: 'number', default: 60, show: { mode: ['every'] } },
    { key: 'cron', label: 'Times (cron)', kind: 'text', raw: true, default: '0 9 * * *', show: { mode: ['at set times'] }, help: 'minute hour day month weekday, in the machine\'s time zone. "0 9 * * 1-5" is 9:00 on weekdays.' },
    { key: 'server', label: 'Server ID', kind: 'text', help: 'Only needed when the bot is in several servers.' },
  ], ['now', 'server']),
  t('start.function', 'Function', 'Timers', [{ key: 'name', label: 'Name', kind: 'text', required: true, raw: true, help: 'Run it from any page with "Run function".' }], ['input']),
  t('start.track', 'Track started', 'Voice', [], ['track', 'queue_length', 'channel', 'server'], { event: 'voice:start' }),
  t('start.trackEnd', 'Track finished', 'Voice', [], ['track', 'queue_length', 'channel', 'server'], { event: 'voice:end' }),
  t('start.queueEnd', 'Queue finished', 'Voice', [], ['channel', 'server'], { event: 'voice:empty' }),
  t('start.trackError', 'Track failed', 'Voice', [], ['track', 'text', 'channel', 'server'], { event: 'voice:error' }),
  t('start.speaking', 'Someone starts talking', 'Voice', [], ['user', 'channel', 'server'], { event: 'voice:speaking', intents: ['GuildVoiceStates'] }),
];

/** Checks one five-field cron expression against a date. */
export function cronMatches(expr, d) {
  const parts = String(expr).trim().split(/\s+/);
  if (parts.length !== 5) throw new Error('A schedule needs five parts: minute hour day month weekday');
  const now = [d.getMinutes(), d.getHours(), d.getDate(), d.getMonth() + 1, d.getDay()];
  const range = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
  const hit = parts.map((part, i) => part.split(',').some((piece) => {
    const m = piece.match(/^(?:\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/);
    if (!m) throw new Error(`"${piece}" is not a valid schedule part`);
    const step = Number(m[3] ?? 1);
    const lo = m[1] === undefined ? range[i][0] : Number(m[1]);
    const hi = m[1] === undefined ? range[i][1] : m[2] !== undefined ? Number(m[2]) : m[3] ? range[i][1] : lo;
    if (step < 1 || lo < range[i][0] || hi > range[i][1] || lo > hi) throw new Error(`"${piece}" is out of range`);
    const values = i === 4 && now[4] === 0 ? [0, 7] : [now[i]]; // Sunday is 0 or 7
    return values.some((v) => v >= lo && v <= hi && (v - lo) % step === 0);
  }));
  const dayRestricted = !parts[2].startsWith('*'); const weekRestricted = !parts[4].startsWith('*');
  const day = dayRestricted && weekRestricted ? hit[2] || hit[4] : hit[2] && hit[4]; // standard cron rule
  return hit[0] && hit[1] && hit[3] && day;
}
