/**
 * Generates `AppIntents.generated.swift` for the iOS target — including
 * one `AppIntent` per shortcut and a single `AppShortcutsProvider`.
 *
 * The generated file:
 *  - Is gated on `#if canImport(AppIntents)` and `@available(iOS 16, *)`
 *    so it compiles cleanly on lower deployment targets.
 *  - Opens a `<scheme>://...` deep link via `UIApplication.shared.open`,
 *    which the React Native `Linking` API will receive.
 */
import { CrossShortcutsConfig, ShortcutDefinition } from '../types';

const swiftIdentifier = (id: string): string =>
  id
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((segment) => segment[0].toUpperCase() + segment.slice(1))
    .join('');

const escapeSwiftString = (s: string): string =>
  s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

// Apple requires every AppShortcut utterance to reference the app name via
// `\(.applicationName)`. We accept three input forms in the user's config:
//   1. Explicit placeholder "${appName}"  → replaced with the interpolation
//   2. Literal app name embedded in the phrase  → auto-substituted
//   3. No mention at all  → we append " with ${appName}" so the build passes
//
// The actual `\(.applicationName)` injection has to happen AFTER Swift
// string escaping (which would otherwise turn the leading `\` into `\\`).
const APP_NAME_TOKEN = '__CROSS_SHORTCUTS_APP_NAME__';

const prepareUtterance = (phrase: string, appName: string): string => {
  let p = phrase;
  // 1. Explicit placeholder
  p = p.replace(/\$\{appName\}/g, APP_NAME_TOKEN);
  // 2. Literal app name (case-insensitive, whole-word boundary)
  if (!p.includes(APP_NAME_TOKEN) && appName) {
    const literalRe = new RegExp(
      `\\b${appName.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}\\b`,
      'i',
    );
    p = p.replace(literalRe, APP_NAME_TOKEN);
  }
  // 3. Neither — append
  if (!p.includes(APP_NAME_TOKEN)) {
    p = `${p.replace(/\s+$/, '')} with ${APP_NAME_TOKEN}`;
  }
  return p;
};

const finalizeUtterance = (escaped: string): string =>
  escaped.replace(new RegExp(APP_NAME_TOKEN, 'g'), '\\(.applicationName)');

const renderIntent = (
  s: ShortcutDefinition,
  scheme: string,
  minVersion: string,
): string => {
  const struct = `${swiftIdentifier(s.id)}Intent`;
  const link = `${scheme}://${s.deepLink.replace(/^\/+/, '')}`;
  const paramQuery = s.parameter?.paramQuery ?? 'q';

  if (!s.parameter) {
    return `
@available(iOS ${minVersion}, *)
struct ${struct}: AppIntent {
  static var title: LocalizedStringResource = "${escapeSwiftString(s.longLabel)}"
  static var description = IntentDescription("${escapeSwiftString(s.longLabel)}")
  static var openAppWhenRun: Bool = true

  func perform() async throws -> some IntentResult {
    DeepLinkOpener.open(URL(string: "${link}")!)
    return .result()
  }
}`;
  }

  const p = s.parameter;
  return `
@available(iOS ${minVersion}, *)
struct ${struct}: AppIntent {
  static var title: LocalizedStringResource = "${escapeSwiftString(s.longLabel)}"
  static var description = IntentDescription("${escapeSwiftString(s.longLabel)}")
  static var openAppWhenRun: Bool = true

  @Parameter(
    title: "${escapeSwiftString(p.title)}",
    description: "${escapeSwiftString(p.description ?? p.title)}",
    requestValueDialog: "${escapeSwiftString(p.description ?? p.title)}"
  )
  var ${p.name}: String?

  func perform() async throws -> some IntentResult {
    var components = URLComponents(string: "${link}")!
    if let value = ${p.name}, !value.isEmpty {
      components.queryItems = [URLQueryItem(name: "${escapeSwiftString(paramQuery)}", value: value)]
    }
    if let url = components.url {
      DeepLinkOpener.open(url)
    }
    return .result()
  }
}`;
};

const renderProvider = (
  cfg: CrossShortcutsConfig,
  minVersion: string,
): string => {
  const items = cfg.shortcuts
    .map((s) => {
      const struct = `${swiftIdentifier(s.id)}Intent`;
      const phrases = s.siriPhrases
        .map(
          (phrase) =>
            `      "${finalizeUtterance(
              escapeSwiftString(prepareUtterance(phrase, cfg.appName)),
            )}"`,
        )
        .join(',\n');
      const sysImage = s.systemImage ? `,\n      systemImageName: "${escapeSwiftString(s.systemImage)}"` : '';
      return `    AppShortcut(
      intent: ${struct}(),
      phrases: [
${phrases}
      ],
      shortTitle: "${escapeSwiftString(s.shortLabel)}"${sysImage}
    )`;
    })
    .join('\n');

  const tile = cfg.ios.shortcutTileColor ? cfg.ios.shortcutTileColor : 'purple';

  return `
@available(iOS ${minVersion}, *)
struct ${swiftIdentifier(cfg.appName)}AppShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
${items}
  }

  static var shortcutTileColor: ShortcutTileColor = .${tile}
}`;
};

export const renderSwift = (cfg: CrossShortcutsConfig): string => {
  const min = cfg.ios.minIosVersion ?? '16.0';
  const intents = cfg.shortcuts.map((s) => renderIntent(s, cfg.scheme, min)).join('\n');
  const provider = renderProvider(cfg, min);

  return `//
// AppIntents.generated.swift
// Auto-generated by react-native-cross-shortcuts.
// DO NOT EDIT BY HAND — re-run \`npx cross-shortcuts sync\` to regenerate.
//

import Foundation

#if canImport(AppIntents)
import AppIntents
import UIKit

@available(iOS ${min}, *)
private enum DeepLinkOpener {
  static func open(_ url: URL) {
    DispatchQueue.main.async {
      UIApplication.shared.open(url, options: [:], completionHandler: nil)
    }
  }
}
${intents}
${provider}

#endif
`;
};

/** NSUserActivityTypes entries to write into Info.plist. */
export const userActivityTypes = (cfg: CrossShortcutsConfig): string[] =>
  cfg.shortcuts.map((s) => `${cfg.android.applicationId}.${s.id}`);
