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
    { key: 'mode', label: 'Runs', kind: 'select', options: ['every', 'daily', 'weekly', 'monthly', 'once', 'at set times'], names: { every: 'Every so many minutes', daily: 'Every day', weekly: 'On certain days', monthly: 'Every month', once: 'Once', 'at set times': 'Custom (cron)' }, default: 'every' },
    { key: 'every', label: 'Every how many minutes', kind: 'number', default: 60, show: { mode: ['every'] } },
    { key: 'days', label: 'Days', kind: 'days', default: ['Mon'], show: { mode: ['weekly'] } }, { key: 'day', label: 'Day of the month', kind: 'number', default: 1, show: { mode: ['monthly'] }, help: '31 is the last day of any month.' },
    { key: 'time', label: 'At', kind: 'text', raw: true, default: '9:00', show: { mode: ['daily', 'weekly', 'monthly'] }, help: 'For more than one time, use commas: 9:00, 18:30.' }, { key: 'date', label: 'Date and time', kind: 'date', show: { mode: ['once'] } },
    { key: 'cron', label: 'Times (cron)', kind: 'text', raw: true, default: '0 9 * * *', show: { mode: ['at set times'] }, help: 'minute hour day month weekday. "0 9 * * 1-5" is 9:00 on weekdays.' },
    { key: 'zone', label: 'Time zone', kind: 'zone', show: { mode: ['daily', 'weekly', 'monthly', 'once', 'at set times'] } },
    { key: 'server', label: 'Server ID', kind: 'text', help: 'Only needed when the bot is in several servers.' },
  ], ['now', 'server']),
  t('start.webhook', 'Webhook received', 'Web', [{ key: 'name', label: 'Name', kind: 'text', required: true, raw: true, help: 'Such as uplight. Each name gets an address of its own.' }, { key: 'server', label: 'Server ID', kind: 'text', help: 'Only needed when the bot is in several servers.' }], ['body', 'query', 'server'], { help: 'Another app starts this flow by sending something to its address.' }),
  t('start.function', 'Function', 'Functions', [{ key: 'name', label: 'Name', kind: 'text', required: true, raw: true, help: 'It becomes a block of its own, under Logic.' }, { key: 'about', label: 'What it does', kind: 'text', raw: true },
    { key: 'inputs', label: 'It asks for', kind: 'list', raw: true, item: [{ key: 'name', label: 'Name', kind: 'text' }, { key: 'help', label: 'Hint', kind: 'text' }] }, { key: 'exits', label: 'Ways out', kind: 'text', raw: true, help: 'Such as: yes, no. Each one gets a wire. Pick one with "Return a value".' }], ['input'], { help: 'Build something once, and use it in any flow.' }),
  t('start.track', 'Track started', 'Voice', [], ['track', 'queue_length', 'channel', 'server'], { event: 'voice:start' }),
  t('start.trackEnd', 'Track finished', 'Voice', [], ['track', 'queue_length', 'channel', 'server'], { event: 'voice:end' }),
  t('start.queueEnd', 'Queue finished', 'Voice', [], ['channel', 'server'], { event: 'voice:empty' }),
  t('start.trackError', 'Track failed', 'Voice', [], ['track', 'text', 'channel', 'server'], { event: 'voice:error' }),
  t('start.speaking', 'Someone starts talking', 'Voice', [], ['user', 'channel', 'server'], { event: 'voice:speaking', intents: ['GuildVoiceStates'] }),
];

/** Checks one five-field cron expression against a date. */
