/**
 * Runtime helpers for React Native apps.
 *
 * Goals:
 *  - Donating a shortcut id from your code (so the system can suggest it).
 *  - Listening for incoming shortcut activations as deep links.
 *
 * Donations:
 *  - On iOS we delegate to `react-native-siri-shortcut` if present (kept
 *    optional so this package has zero hard mobile deps).
 *  - On Android donations are not first-class for static shortcuts — we
 *    no-op there; dynamic shortcuts will arrive in a future version.
 *
 * Listening:
 *  - We expose `addShortcutListener` which is a thin wrapper over
 *    React Native's `Linking` API filtering for the configured scheme.
 */

type LinkingLike = {
  addEventListener: (
    event: 'url',
    listener: (event: { url: string }) => void,
  ) => { remove: () => void } | void;
  getInitialURL: () => Promise<string | null>;
  removeEventListener?: (
    event: 'url',
    listener: (event: { url: string }) => void,
  ) => void;
};

let cachedLinking: LinkingLike | null | undefined;
const getLinking = (): LinkingLike | null => {
  if (cachedLinking !== undefined) return cachedLinking;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rn = require('react-native');
    cachedLinking = rn.Linking ?? null;
  } catch {
    cachedLinking = null;
  }
  return cachedLinking ?? null;
};

export interface ShortcutEvent {
  /** Path part after the scheme, e.g. `wisdom-card`. */
  id: string;
  /** Original URL string. */
  url: string;
  /** Parsed query parameters. */
  params: Record<string, string>;
}

export interface ShortcutListenerOptions {
  scheme: string;
  /** Fire for the URL the app was launched with. Default: true. */
  emitInitialUrl?: boolean;
}

const parseUrl = (
  url: string,
  scheme: string,
): ShortcutEvent | null => {
  const prefix = `${scheme}://`;
  if (!url.startsWith(prefix)) return null;
  const rest = url.slice(prefix.length);
  const [pathRaw, queryRaw = ''] = rest.split('?');
  const id = pathRaw.replace(/\/+$/, '');
  const params: Record<string, string> = {};
  if (queryRaw) {
    queryRaw.split('&').forEach((kv) => {
      const [k, v = ''] = kv.split('=');
      if (k) params[decodeURIComponent(k)] = decodeURIComponent(v);
    });
  }
  return { id, url, params };
};

export const addShortcutListener = (
  options: ShortcutListenerOptions,
  handler: (event: ShortcutEvent) => void,
): (() => void) => {
  const linking = getLinking();
  if (!linking) return () => undefined;

  const onUrl = ({ url }: { url: string }) => {
    const event = parseUrl(url, options.scheme);
    if (event) handler(event);
  };

  const sub = linking.addEventListener('url', onUrl);

  if (options.emitInitialUrl !== false) {
    linking.getInitialURL().then((url) => {
      if (url) onUrl({ url });
    });
  }

  return () => {
    if (sub && typeof sub.remove === 'function') {
      sub.remove();
    } else if (typeof linking.removeEventListener === 'function') {
      linking.removeEventListener('url', onUrl);
    }
  };
};

// ----------------------------------------------------------------- //
// Donations (optional iOS integration)
// ----------------------------------------------------------------- //

interface SiriShortcutLib {
  donateShortcut: (options: {
    activityType: string;
    title: string;
    userInfo?: Record<string, unknown>;
    keywords?: string[];
    persistentIdentifier?: string;
    suggestedInvocationPhrase?: string;
    isEligibleForSearch?: boolean;
    isEligibleForPrediction?: boolean;
  }) => void;
}

let cachedSiri: SiriShortcutLib | null | undefined;
const getSiri = (): SiriShortcutLib | null => {
  if (cachedSiri !== undefined) return cachedSiri;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    cachedSiri = require('react-native-siri-shortcut') as SiriShortcutLib;
  } catch {
    cachedSiri = null;
  }
  return cachedSiri ?? null;
};

export interface DonateOptions {
  applicationId: string;
  shortcutId: string;
  title: string;
  invocationPhrase?: string;
}

export const donateShortcut = (options: DonateOptions): void => {
  const siri = getSiri();
  if (!siri) return;
  try {
    siri.donateShortcut({
      activityType: `${options.applicationId}.${options.shortcutId}`,
      title: options.title,
      keywords: [options.shortcutId, options.title],
      persistentIdentifier: options.shortcutId,
      suggestedInvocationPhrase: options.invocationPhrase,
      isEligibleForSearch: true,
      isEligibleForPrediction: true,
    });
  } catch {
    // best-effort; never throw to caller
  }
};
