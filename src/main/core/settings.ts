import { readJson, writeJson, type Layout } from './paths.ts';

export type Settings = {
  nick: string;
  nicks: string[];             // the player's own nicks, shown after the presets
  skinId: string | null;
  skinModel: 'classic' | 'slim' | null; // null: the skin's own model
  fullscreen: boolean;
  closeOnLaunch: boolean;      // hide the launcher while the game runs
  channelUrl: string;          // where the channel manifest (which Horizon build) lives
  lastWorld: string | null;
  lastServer: string | null;
  lastTag: string | null;      // the Horizon build played last: used offline, when the channel can't be fetched
};

// Ready-made nicks (Minecraft allows only latin letters, digits and _), the first is the default.
export const NICK_PRESETS = ['Kabil_John', 'Koch_Bratan', 'Verity', 'Lord_Verity', 'falsity', 'tom_Perl', 'Vozduh'];

// The real channel URL is set at release time (the author's GitHub Releases); a file:// one is fine for development.
// The "horizon" release of the launcher's repository holds channel.json and the Horizon build it points to.
export const DEFAULT_CHANNEL = 'https://github.com/dmitriipleshkan-cloud/brone-launcher/releases/download/horizon/channel.json';

export const defaults = (): Settings => ({
  nick: NICK_PRESETS[0], nicks: [], skinId: null, skinModel: null, fullscreen: false, closeOnLaunch: true,
  channelUrl: process.env.BRONE_CHANNEL || DEFAULT_CHANNEL, lastWorld: null, lastServer: null, lastTag: null,
});

export function loadSettings(L: Layout): Settings {
  const s = { ...defaults(), ...readJson<Partial<Settings>>(L.settings, {}) };
  if (!s.nick) s.nick = NICK_PRESETS[0];
  // the channel always comes from the program (an update may move it), never from what an older version saved
  s.channelUrl = process.env.BRONE_CHANNEL || DEFAULT_CHANNEL;
  if (!Array.isArray(s.nicks)) s.nicks = [];
  return s;
}

export function saveSettings(L: Layout, patch: Partial<Settings>): Settings {
  const next = { ...loadSettings(L), ...patch };
  writeJson(L.settings, next);
  return next;
}
