import { ButtonStyle, ComponentType as C, MessageFlags, TextInputStyle, PollLayoutType, parseEmoji } from 'discord.js';
import * as P from '../public.js';
import { show } from '../template.js';

const M = (type, title, category, fields, run, more = {}) => ({ type, kind: 'action', category, title, fields, run, discord: true, ...more });
const chan = { key: 'channel', label: 'Channel', kind: 'channel', of: 'message', default: '{{channel.id}}', required: true };
const msgId = { key: 'message', label: 'Message', kind: 'text', default: '{{message.id}}', required: true };
const priv = { key: 'private', label: 'Only they can see it', kind: 'bool', default: false };

const embed = [
  { key: 'title', label: 'Title', kind: 'text' }, { key: 'description', label: 'Description', kind: 'area' },
  { key: 'color', label: 'Color', kind: 'color' }, { key: 'url', label: 'Title link', kind: 'text' },
  { key: 'image', label: 'Image address', kind: 'text' }, { key: 'thumbnail', label: 'Thumbnail address', kind: 'text' },
  { key: 'author', label: 'Author', kind: 'text' }, { key: 'authorIcon', label: 'Author icon address', kind: 'text' },
  { key: 'footer', label: 'Footer', kind: 'text' }, { key: 'timestamp', label: 'Show the time', kind: 'bool' },
  { key: 'embedFields', label: 'Fields', kind: 'list', item: [{ key: 'name', label: 'Name', kind: 'text' }, { key: 'value', label: 'Value', kind: 'area' }, { key: 'inline', label: 'Side by side', kind: 'bool' }] },
].map((f) => ({ ...f, group: 'Embed' }));
const STYLES = { blue: ButtonStyle.Primary, grey: ButtonStyle.Secondary, green: ButtonStyle.Success, red: ButtonStyle.Danger, link: ButtonStyle.Link };
const buttons = { key: 'buttons', label: 'Buttons', kind: 'list', group: 'Buttons', item: [{ key: 'label', label: 'Label', kind: 'text' }, { key: 'style', label: 'Style', kind: 'select', options: Object.keys(STYLES), default: 'blue' }, { key: 'id', label: 'ID, or address for a link', kind: 'text' }, { key: 'emoji', label: 'Emoji', kind: 'text' }, { key: 'disabled', label: 'Disabled', kind: 'bool' }] };
const MENUS = { choices: C.StringSelect, users: C.UserSelect, roles: C.RoleSelect, channels: C.ChannelSelect, 'users and roles': C.MentionableSelect };
const menus = { key: 'menus', label: 'Menus', kind: 'list', group: 'Menus', item: [{ key: 'id', label: 'ID', kind: 'text' }, { key: 'type', label: 'Lists', kind: 'select', options: Object.keys(MENUS), default: 'choices' }, { key: 'placeholder', label: 'Placeholder', kind: 'text' }, { key: 'choices', label: 'Choices, one per line: Label = value', kind: 'area' }, { key: 'min', label: 'Pick at least', kind: 'number' }, { key: 'max', label: 'Pick at most', kind: 'number' }] };
const extras = [
  { key: 'files', label: 'Attach files', kind: 'list', group: 'Files and pings', item: [{ key: 'from', label: 'Address or file name', kind: 'text' }, { key: 'name', label: 'Show as', kind: 'text' }] },
  { key: 'pings', label: 'Who it can ping', kind: 'select', options: ['people only', 'people and roles', 'everyone', 'nobody'], default: 'people only', group: 'Files and pings', help: 'Keeps user text from pinging @everyone.' },
  { key: 'silent', label: 'Send without a notification', kind: 'bool', group: 'Files and pings' },
];
export const body = [{ key: 'content', label: 'Message', kind: 'area' }, ...embed, buttons, menus, ...extras];

const mentions = (p) => ({ parse: { 'people only': ['users'], 'people and roles': ['users', 'roles'], everyone: ['users', 'roles', 'everyone'], nobody: [] }[p ?? 'people only'] });
const color = (c) => { if (!c) return undefined; const m = String(c).match(/^#?([0-9a-f]{6})$/i); if (!m) throw new Error(`"${c}" is not a color like #5b8cff`); return parseInt(m[1], 16); };
/** "Label = value" lines, or a list of values. */
export const choices = (v) => (Array.isArray(v) ? v : show(v).split('\n')).map((x) => (typeof x === 'object' && x ? { label: show(x.label ?? x.name ?? x), value: show(x.value ?? x.id ?? x) } : (() => { const [a, ...b] = show(x).split('='); return { label: a.trim(), value: (b.join('=') || a).trim() }; })())).filter((x) => x.label).map((x) => ({ label: x.label.slice(0, 100), value: x.value.slice(0, 100) }));
const id = (v, what) => { const s = show(v); if (!s) throw new Error(`A ${what} has no ID`); if (s.length > 100) throw new Error(`The ${what} ID is longer than 100 characters`); return s; };
const emojiOf = (e) => { const { id: eid, name, animated } = parseEmoji(show(e)); return eid ? { id: eid, name, animated } : { name }; };
const button = (b) => ({ type: C.Button, style: STYLES[b.style ?? 'blue'], ...(b.label ? { label: show(b.label) } : {}), ...(b.emoji ? { emoji: emojiOf(b.emoji) } : {}), disabled: !!b.disabled, ...(b.style === 'link' ? { url: show(b.id) } : { customId: id(b.id, 'button') }) });
const menu = (m) => ({ type: MENUS[m.type ?? 'choices'], customId: id(m.id, 'menu'), ...(m.placeholder ? { placeholder: show(m.placeholder) } : {}), ...(m.min !== undefined && m.min !== '' ? { minValues: m.min } : {}), ...(m.max ? { maxValues: m.max } : {}), ...((m.type ?? 'choices') === 'choices' ? { options: choices(m.choices) } : {}) });
const rows = (bs, ms) => [
  ...Array.from({ length: Math.ceil(bs.length / 5) }, (_, i) => ({ type: C.ActionRow, components: bs.slice(i * 5, i * 5 + 5).map(button) })),
  ...ms.map((m) => ({ type: C.ActionRow, components: [menu(m)] })),
];

export async function payload(c, ctx) {
  const hasEmbed = c.title || c.description || c.image || c.thumbnail || c.author || c.footer || c.embedFields?.length;
  const out = {
    content: show(c.content), allowedMentions: mentions(c.pings),
    embeds: hasEmbed ? [{
      title: c.title || undefined, description: c.description ? show(c.description) : undefined, url: c.url || undefined, color: color(c.color),
      image: c.image ? { url: c.image } : undefined, thumbnail: c.thumbnail ? { url: c.thumbnail } : undefined,
      author: c.author ? { name: show(c.author), iconURL: c.authorIcon || undefined } : undefined, footer: c.footer ? { text: show(c.footer) } : undefined,
      timestamp: c.timestamp ? new Date().toISOString() : undefined, fields: c.embedFields.map((f) => ({ name: show(f.name), value: show(f.value), inline: !!f.inline })),
    }] : [],
    components: rows(c.buttons ?? [], c.menus ?? []),
    files: await Promise.all((c.files ?? []).map((f) => ctx.attachment(f.from, f.name))),
    ...(c.silent ? { flags: MessageFlags.SuppressNotifications } : {}),
  };
  if (!out.content && !out.embeds.length && !out.components.length && !out.files.length) throw new Error('The message is empty');
  return out;
}

const FORM = { 'short text': 'short', paragraph: 'para', choices: C.StringSelect, users: C.UserSelect, roles: C.RoleSelect, channels: C.ChannelSelect, 'users and roles': C.MentionableSelect, 'pick one': C.RadioGroup, checkboxes: C.CheckboxGroup, 'yes/no': C.Checkbox, file: C.FileUpload, 'just text': C.TextDisplay };
function formPart(f) {
  const type = FORM[f.type ?? 'short text'];
  if (type === C.TextDisplay) return { type, content: show(f.label) };
  const customId = id(f.id, 'form field'); const required = f.required !== false;
  let component;
  if (type === 'short' || type === 'para') component = { type: C.TextInput, customId, required, style: type === 'short' ? TextInputStyle.Short : TextInputStyle.Paragraph, ...(f.value ? { value: show(f.value) } : {}), ...(f.placeholder ? { placeholder: show(f.placeholder) } : {}) };
  else if (type === C.Checkbox) component = { type, customId };
  else component = { type, customId, required, ...([C.StringSelect, C.RadioGroup, C.CheckboxGroup].includes(type) ? { options: choices(f.choices) } : {}) };
  return { type: C.Label, label: show(f.label).slice(0, 45), ...(f.description ? { description: show(f.description).slice(0, 100) } : {}), component };
}

const PARTS = {
  text: (p) => ({ type: C.TextDisplay, content: show(p.text) }),
  'text with image': (p) => ({ type: C.Section, components: [{ type: C.TextDisplay, content: show(p.text) }], accessory: { type: C.Thumbnail, media: { url: show(p.link) } } }),
  'text with button': (p) => ({ type: C.Section, components: [{ type: C.TextDisplay, content: show(p.text) }], accessory: button({ label: p.label, id: p.link, style: p.style }) }),
  images: (p) => ({ type: C.MediaGallery, items: show(p.link).split(/\s+/).filter(Boolean).map((url) => ({ media: { url } })) }),
  line: () => ({ type: C.Separator, divider: true, spacing: 1 }),
  space: () => ({ type: C.Separator, divider: false, spacing: 2 }),
  button: (p) => ({ type: C.ActionRow, components: [button({ label: p.label, id: p.link, style: p.style })] }),
};

export default [
  M('msg.reply', 'Reply', 'Messages', [...body, priv], async (c, ctx) => ({ result: P.message(await ctx.reply(await payload(c, ctx), c.private)) }), { saveAs: 'sent', help: 'Answers a command, button or form, or replies to the message that started this.' }),
  M('msg.send', 'Send message', 'Messages', [chan, ...body], async (c, ctx) => ({ result: P.message(await (await ctx.channel(c.channel)).send(await payload(c, ctx))) }), { saveAs: 'sent' }),
  M('msg.dm', 'Send DM', 'Messages', [{ key: 'user', label: 'To', kind: 'user', default: '{{user.id}}', required: true }, ...body], async (c, ctx) => ({ result: P.message(await (await ctx.user(c.user)).send(await payload(c, ctx))) }), { saveAs: 'sent' }),
  M('msg.layout', 'Send layout', 'Messages', [
    { key: 'where', label: 'Send as', kind: 'select', options: ['reply', 'channel message'], default: 'reply' }, { ...chan, show: { where: ['channel message'] } }, { ...priv, show: { where: ['reply'] } },
    { key: 'accent', label: 'Accent color', kind: 'color' }, { key: 'boxed', label: 'Put it in a box', kind: 'bool', default: true },
    { key: 'parts', label: 'Parts', kind: 'list', item: [{ key: 'type', label: 'Part', kind: 'select', options: Object.keys(PARTS), default: 'text' }, { key: 'text', label: 'Text', kind: 'area' }, { key: 'link', label: 'Image address, or button ID', kind: 'text' }, { key: 'label', label: 'Button label', kind: 'text' }, { key: 'style', label: 'Button style', kind: 'select', options: Object.keys(STYLES), default: 'blue' }] },
    extras[1],
  ], async (c, ctx) => {
    if (!c.parts.length) throw new Error('Add at least one part');
    const parts = c.parts.map((p) => PARTS[p.type ?? 'text'](p));
    const msg = { components: c.boxed ? [{ type: C.Container, components: parts, ...(c.accent ? { accentColor: color(c.accent) } : {}) }] : parts, flags: MessageFlags.IsComponentsV2, allowedMentions: mentions(c.pings) };
    return { result: P.message(c.where === 'reply' ? await ctx.reply(msg, c.private) : await (await ctx.channel(c.channel)).send(msg)) };
  }, { saveAs: 'sent', help: "Discord's newer message style. It cannot be mixed with embeds." }),
  M('msg.poll', 'Send poll', 'Messages', [chan, { key: 'question', label: 'Question', kind: 'text', required: true }, { key: 'answers', label: 'Answers, one per line', kind: 'area', required: true }, { key: 'hours', label: 'Open for how many hours', kind: 'number', default: 24 }, { key: 'multiple', label: 'Allow several answers', kind: 'bool' }],
    async (c, ctx) => ({ result: P.message(await (await ctx.channel(c.channel)).send({ poll: { question: { text: show(c.question) }, answers: choices(c.answers).map((a) => ({ text: a.label })), duration: c.hours || 24, allowMultiselect: !!c.multiple, layoutType: PollLayoutType.Default } })) }), { saveAs: 'sent' }),
  M('msg.endPoll', 'End poll', 'Messages', [chan, msgId], async (c, ctx) => { const m = await ctx.message(c.channel, c.message); if (!m.poll) throw new Error('That message has no poll'); await m.poll.end(); }),
  M('msg.edit', 'Edit message', 'Messages', [chan, msgId, ...body], async (c, ctx) => ({ result: P.message(await (await ctx.message(c.channel, c.message)).edit(await payload(c, ctx))) }), { saveAs: 'sent' }),
  M('msg.delete', 'Delete message', 'Messages', [chan, msgId], async (c, ctx) => { await (await ctx.message(c.channel, c.message)).delete(); }),
  M('msg.purge', 'Delete many messages', 'Messages', [chan, { key: 'count', label: 'How many', kind: 'number', default: 10, required: true }], async (c, ctx) => {
    if (c.count < 1 || c.count > 100) throw new Error('Discord allows 1 to 100 at a time');
    return { result: (await (await ctx.channel(c.channel)).bulkDelete(c.count, true)).size };
  }, { saveAs: 'deleted', help: 'Discord skips messages older than 14 days.' }),
  M('msg.get', 'Get message', 'Messages', [chan, msgId], async (c, ctx) => ({ result: P.message(await ctx.message(c.channel, c.message)) }), { saveAs: 'found' }),
  M('msg.list', 'Get recent messages', 'Messages', [chan, { key: 'count', label: 'How many', kind: 'number', default: 20 }], async (c, ctx) => ({ result: P.list(await (await ctx.channel(c.channel)).messages.fetch({ limit: Math.min(Math.max(c.count || 20, 1), 100) }), P.message) }), { saveAs: 'messages' }),
  M('msg.pin', 'Pin message', 'Messages', [chan, msgId], async (c, ctx) => { await (await ctx.message(c.channel, c.message)).pin(); }),
  M('msg.unpin', 'Unpin message', 'Messages', [chan, msgId], async (c, ctx) => { await (await ctx.message(c.channel, c.message)).unpin(); }),
  M('msg.react', 'Add reactions', 'Messages', [chan, msgId, { key: 'emoji', label: 'Emoji, separated by spaces', kind: 'text', default: '👍', required: true }], async (c, ctx) => { const m = await ctx.message(c.channel, c.message); for (const e of show(c.emoji).split(/\s+/).filter(Boolean)) await m.react(e); }),
  M('msg.unreact', 'Remove reactions', 'Messages', [chan, msgId, { key: 'emoji', label: 'Emoji', kind: 'text', help: 'Empty clears them all.' }, { key: 'user', label: 'Only from', kind: 'user' }], async (c, ctx) => {
    const m = await ctx.message(c.channel, c.message);
    if (!c.emoji) return void (await m.reactions.removeAll());
    const r = m.reactions.cache.find((x) => [x.emoji.id, x.emoji.name, x.emoji.toString()].includes(show(c.emoji)));
    if (!r) throw new Error('That message does not have this reaction');
    await (c.user ? r.users.remove((await ctx.user(c.user)).id) : r.remove());
  }),
  M('msg.forward', 'Forward message', 'Messages', [chan, msgId, { key: 'to', label: 'To channel', kind: 'channel', of: 'message', required: true }], async (c, ctx) => ({ result: P.message(await (await ctx.message(c.channel, c.message)).forward(await ctx.channel(c.to))) }), { saveAs: 'sent' }),
  M('msg.publish', 'Publish announcement', 'Messages', [chan, msgId], async (c, ctx) => { await (await ctx.message(c.channel, c.message)).crosspost(); }),
  M('msg.typing', 'Show typing', 'Messages', [chan], async (c, ctx) => { await (await ctx.channel(c.channel)).sendTyping(); }),
  M('msg.webhook', 'Send as someone else', 'Messages', [chan, { key: 'name', label: 'Name', kind: 'text', required: true }, { key: 'avatar', label: 'Avatar address', kind: 'text' }, ...body], async (c, ctx) => {
    let ch = await ctx.channel(c.channel); const threadId = ch.isThread() ? ch.id : undefined; if (threadId) ch = ch.parent;
    const hooks = await ch.fetchWebhooks();
    const hook = hooks.find((h) => h.token && h.owner?.id === ctx.client.user.id) ?? await ch.createWebhook({ name: 'OSBot' });
    return { result: P.message(await hook.send({ ...(await payload(c, ctx)), username: show(c.name), avatarURL: c.avatar || undefined, threadId })) };
  }, { saveAs: 'sent' }),

  M('int.form', 'Open form', 'Interactions', [{ key: 'id', label: 'ID', kind: 'text', required: true, help: 'Catch it with a "Form submitted" start.' }, { key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'parts', label: 'Fields', kind: 'list', item: [{ key: 'id', label: 'ID', kind: 'text' }, { key: 'label', label: 'Label', kind: 'text' }, { key: 'type', label: 'Type', kind: 'select', options: Object.keys(FORM), default: 'short text' }, { key: 'description', label: 'Hint', kind: 'text' }, { key: 'placeholder', label: 'Placeholder', kind: 'text' }, { key: 'value', label: 'Filled in with', kind: 'text' }, { key: 'choices', label: 'Choices, one per line', kind: 'area' }, { key: 'required', label: 'Required', kind: 'bool', default: true }] }], async (c, ctx) => {
    if (!c.parts.length || c.parts.length > 5) throw new Error('A form needs 1 to 5 fields');
    await ctx.form({ customId: id(c.id, 'form'), title: show(c.title).slice(0, 45), components: c.parts.map(formPart) });
  }, { help: 'Must be the first answer to a command or button, within 3 seconds.' }),
  M('int.update', 'Change the clicked message', 'Interactions', body, async (c, ctx) => { await ctx.update(await payload(c, ctx)); }),
  M('int.defer', 'Show "thinking…"', 'Interactions', [priv], async (c, ctx) => { await ctx.defer(c.private); }, { help: 'Happens by itself after 2 seconds.' }),
  M('int.editReply', 'Edit reply', 'Interactions', body, async (c, ctx) => ({ result: P.message(await ctx.need('interaction').editReply(await payload(c, ctx))) }), { saveAs: 'sent' }),
  M('int.deleteReply', 'Delete reply', 'Interactions', [], async (c, ctx) => { await ctx.need('interaction').deleteReply(); }),
  M('int.suggest', 'Show suggestions', 'Interactions', [{ key: 'choices', label: 'Suggestions, one per line', kind: 'area', required: true }, { key: 'filter', label: 'Only ones that match', kind: 'bool', default: true }], async (c, ctx) => {
    const typed = show(ctx.vars.typed).toLowerCase();
    const all = choices(c.choices).filter((x) => !c.filter || x.label.toLowerCase().includes(typed)).slice(0, 25);
    // discord.js sends values as typed; number options reject strings.
    const numeric = ctx.vars.typed_type === 4 || ctx.vars.typed_type === 10;
    await ctx.need('interaction').respond(all.map((x) => ({ name: x.label, value: numeric ? Number(x.value) : x.value })));
  }),
  M('int.waitClick', 'Wait for a click', 'Interactions', [{ key: 'id', label: 'Button or menu ID', kind: 'text', required: true, help: 'End with * to match a prefix.' }, { key: 'user', label: 'Only from', kind: 'user', default: '{{user.id}}' }, { key: 'seconds', label: 'Give up after (seconds)', kind: 'number', default: 60, required: true }], async (c, ctx) => {
    const i = await ctx.waitFor('interactionCreate', (x) => x.isMessageComponent() && ctx.matches(c.id, x.customId) !== null && (!c.user || x.user.id === ctx.idOf(c.user)), c.seconds);
    if (!i) return { port: 'timeout' };
    ctx.adopt(i); ctx.vars.message = P.message(i.message);
    return { port: 'clicked', result: { id: i.customId, extra: ctx.matches(c.id, i.customId), values: i.values ?? [], user: P.user(i.user) } };
  }, { ports: ['clicked', 'timeout'], dryPort: 'clicked', saveAs: 'click' }),
  M('int.waitMessage', 'Wait for a message', 'Interactions', [chan, { key: 'user', label: 'Only from', kind: 'user', default: '{{user.id}}' }, { key: 'seconds', label: 'Give up after (seconds)', kind: 'number', default: 60, required: true }], async (c, ctx) => {
    const ch = await ctx.channel(c.channel);
    const m = await ctx.waitFor('messageCreate', (x) => x.channelId === ch.id && !x.author.bot && (!c.user || x.author.id === ctx.idOf(c.user)), c.seconds);
    return m ? { port: 'got', result: P.message(m) } : { port: 'timeout' };
  }, { ports: ['got', 'timeout'], dryPort: 'got', saveAs: 'answer', intents: ['GuildMessages', 'DirectMessages', 'MessageContent'] }),
];
