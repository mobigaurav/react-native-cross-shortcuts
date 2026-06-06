/**
 * Public types for the shared shortcuts config schema.
 */
export type AssistantBII =
  | 'actions.intent.OPEN_APP_FEATURE'
  | 'actions.intent.GET_THING'
  | 'actions.intent.GET_HOROSCOPE'
  | 'actions.intent.CREATE_NOTE'
  | 'actions.intent.START_EXERCISE'
  | (string & {});

export interface ShortcutDefinition {
  /** Stable id used by the runtime API and as XML id on Android. */
  id: string;
  /** Short, button-friendly label. */
  shortLabel: string;
  /** Longer descriptive label (used in Spotlight + long-press menus). */
  longLabel: string;
  /** SF Symbol name (iOS) — e.g. `sparkles`. */
  systemImage?: string;
  /** Path appended to the URL scheme, e.g. `/wisdom-card`. */
  deepLink: string;
  /** Spoken phrases to register with Siri (use `${appName}` placeholder). */
  siriPhrases: string[];
  /** Optional spoken-input parameter; appended as `?<paramQuery>=...`. */
  parameter?: {
    name: string;
    title: string;
    description?: string;
    /** URL query key for the parameter. Defaults to `q`. */
    paramQuery?: string;
  };
  /** Google Assistant Built-in Intent for Android App Actions. */
  assistantBII?: AssistantBII;
  /** Aliases for the Android App-Actions entity. */
  androidAliases?: string[];
}

export interface CrossShortcutsConfig {
  /** Custom URL scheme used for deep-linking (e.g. `vedicai`). */
  scheme: string;
  /** Human-readable app name used inside Siri phrases (e.g. `Vedic AI`). */
  appName: string;
  /** iOS-specific options. */
  ios: {
    /** Path to the `.xcodeproj` (relative to project root). */
    xcodeprojPath: string;
    /** Xcode target name to attach the generated Swift file to. */
    targetName: string;
    /** Group inside the project (usually same as targetName). */
    groupName?: string;
    /** Where the generated Swift file is written, relative to project root. */
    swiftOutputPath: string;
    /** iOS Info.plist path (relative to project root) for NSUserActivityTypes. */
    infoPlistPath: string;
    /** Minimum iOS version for App Intents (default 16.0). */
    minIosVersion?: string;
    /** Tile color for `AppShortcutsProvider`. */
    shortcutTileColor?:
      | 'red'
      | 'orange'
      | 'yellow'
      | 'green'
      | 'teal'
      | 'blue'
      | 'purple'
      | 'pink'
      | 'grayBlue'
      | 'navy';
  };
  /** Android-specific options. */
  android: {
    /** Path to the Android module (e.g. `android/app`). */
    modulePath: string;
    /** Java package of the launcher Activity (e.g. `com.vedicai`). */
    applicationId: string;
    /** Activity class to receive shortcut intents. Defaults to `.MainActivity`. */
    mainActivity?: string;
  };
  /** All shortcuts, single source of truth across platforms. */
  shortcuts: ShortcutDefinition[];
}

/**
 * Helper for type-safe config files. No runtime behavior — just narrows types.
 */
export const defineShortcuts = (config: CrossShortcutsConfig): CrossShortcutsConfig => config;
