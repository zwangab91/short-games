/* Per-game desktop settings: shell/build/<game>.json in the repo, copied next to the game as shell.json
   in a packaged build. */
export interface GameConfig {
  /** Folder name under games/. */
  game: string;
  /** Window title and executable name. */
  productName: string;
  /** Steam app id. 480 (Valve's Spacewar test app) until the game has its own. */
  appId: number;
  /** Store page for builds without Steam (https only). */
  storeUrl?: string;
  /** Version shown to the game (`info.version`). */
  version?: string;
}

export function parseConfig(text: string, where = 'config'): GameConfig {
  const raw = JSON.parse(text) as Record<string, unknown>;
  const fail = (m: string): never => {
    throw new Error(`${where}: ${m}`);
  };
  if (typeof raw.game !== 'string' || !/^[a-z0-9_-]+$/i.test(raw.game)) fail('"game" must be the game folder name');
  if (typeof raw.productName !== 'string' || !raw.productName.trim()) fail('"productName" is missing');
  if (!Number.isInteger(raw.appId) || (raw.appId as number) < 0) fail('"appId" must be a whole number (480 for testing)');
  if (raw.storeUrl !== undefined && (typeof raw.storeUrl !== 'string' || !/^https:\/\//.test(raw.storeUrl))) fail('"storeUrl" must start with https://');
  if (raw.version !== undefined && typeof raw.version !== 'string') fail('"version" must be a string');
  return {
    game: raw.game as string,
    productName: raw.productName as string,
    appId: raw.appId as number,
    storeUrl: raw.storeUrl as string | undefined,
    version: raw.version as string | undefined,
  };
}

/** Steam's language API names (ISteamApps::GetCurrentGameLanguage) to the codes the games use. */
const STEAM_LANGUAGES: Record<string, string> = {
  arabic: 'ar', brazilian: 'pt-br', bulgarian: 'bg', czech: 'cs', danish: 'da', dutch: 'nl', english: 'en',
  finnish: 'fi', french: 'fr', german: 'de', greek: 'el', hungarian: 'hu', indonesian: 'id', italian: 'it',
  japanese: 'ja', koreana: 'ko', latam: 'es-419', norwegian: 'no', polish: 'pl', portuguese: 'pt', romanian: 'ro',
  russian: 'ru', schinese: 'zh-cn', spanish: 'es', swedish: 'sv', tchinese: 'zh-tw', thai: 'th', turkish: 'tr',
  ukrainian: 'uk', vietnamese: 'vi',
};

export function steamLanguageToCode(name: string | null | undefined): string | null {
  if (!name) return null;
  return STEAM_LANGUAGES[name.toLowerCase()] ?? null;
}
