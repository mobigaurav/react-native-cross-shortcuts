#!/usr/bin/env node
/* eslint-disable no-console */
import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { CrossShortcutsConfig } from './types';
import { renderSwift, userActivityTypes } from './codegen/ios';
import {
  renderShortcutsXml,
  renderActionsXml,
  renderStringsXmlPartial,
  manifestPatches,
} from './codegen/android';
import {
  patchInfoPlist,
  patchAndroidManifest,
  upsertStringsXml,
} from './codegen/manifest';

const log = (msg: string): void => console.log(`[cross-shortcuts] ${msg}`);
const warn = (msg: string): void => console.warn(`[cross-shortcuts] ${msg}`);

const usage = (): never => {
  console.error(`
Usage:
  cross-shortcuts sync [--config <path>] [--root <path>]

Options:
  --config <path>   Path to shortcuts.config.{ts,js,json}. Default: ./shortcuts.config.json
  --root   <path>   Project root that paths in the config are resolved against. Default: cwd
  --skip-ios        Skip iOS code generation
  --skip-android    Skip Android code generation
  --dry-run         Print actions without writing files
`);
  process.exit(1);
};

interface CliOpts {
  config: string;
  root: string;
  skipIos: boolean;
  skipAndroid: boolean;
  dryRun: boolean;
  command: string;
}

const parseArgs = (): CliOpts => {
  const args = process.argv.slice(2);
  if (args.length === 0) usage();
  const command = args[0];
  if (command !== 'sync') usage();

  const opts: CliOpts = {
    config: './shortcuts.config.json',
    root: process.cwd(),
    skipIos: false,
    skipAndroid: false,
    dryRun: false,
    command,
  };
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a === '--config') opts.config = args[++i];
    else if (a === '--root') opts.root = args[++i];
    else if (a === '--skip-ios') opts.skipIos = true;
    else if (a === '--skip-android') opts.skipAndroid = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else usage();
  }
  return opts;
};

const loadConfig = (configPath: string): CrossShortcutsConfig => {
  const abs = path.resolve(configPath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Config not found: ${abs}`);
  }
  const ext = path.extname(abs);
  if (ext === '.json') {
    return JSON.parse(fs.readFileSync(abs, 'utf8')) as CrossShortcutsConfig;
  }
  if (ext === '.js' || ext === '.cjs') {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const m = require(abs);
    return (m.default ?? m) as CrossShortcutsConfig;
  }
  throw new Error(
    `Unsupported config extension '${ext}'. Use .json or .js/.cjs (compile .ts to .js first, or use a JSON file).`,
  );
};

const writeFileEnsured = (target: string, content: string, dry: boolean): void => {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (dry) {
    log(`(dry) would write ${target} (${content.length} bytes)`);
    return;
  }
  fs.writeFileSync(target, content);
  log(`wrote ${target}`);
};

const generateIos = (cfg: CrossShortcutsConfig, root: string, dry: boolean): void => {
  const swiftOut = path.resolve(root, cfg.ios.swiftOutputPath);
  const swift = renderSwift(cfg);
  writeFileEnsured(swiftOut, swift, dry);

  const plistPath = path.resolve(root, cfg.ios.infoPlistPath);
  const types = userActivityTypes(cfg);
  if (dry) {
    log(`(dry) would patch ${plistPath} with ${types.length} NSUserActivityTypes`);
  } else if (patchInfoPlist(plistPath, types)) {
    log(`patched ${plistPath} (NSUserActivityTypes)`);
  }

  const xcodeproj = path.resolve(root, cfg.ios.xcodeprojPath);
  const swiftRel = path.relative(path.dirname(xcodeproj), swiftOut);
  const ruby = path.resolve(__dirname, '..', 'scripts', 'add_swift_to_pbxproj.rb');
  if (dry) {
    log(`(dry) would inject ${swiftRel} into ${xcodeproj} via ${ruby}`);
    return;
  }
  try {
    const out = execFileSync(
      'ruby',
      [
        ruby,
        '--project',
        xcodeproj,
        '--target',
        cfg.ios.targetName,
        '--group',
        cfg.ios.groupName ?? cfg.ios.targetName,
        '--file',
        swiftRel,
      ],
      { encoding: 'utf8' },
    );
    process.stdout.write(out);
  } catch (e) {
    warn(
      `PBXProj injection failed (Ruby + xcodeproj gem required). ` +
        `Run \`gem install xcodeproj\` or open Xcode and add the file manually.`,
    );
    throw e;
  }
};

const generateAndroid = (
  cfg: CrossShortcutsConfig,
  root: string,
  dry: boolean,
): void => {
  const moduleDir = path.resolve(root, cfg.android.modulePath);
  const xmlDir = path.join(moduleDir, 'src', 'main', 'res', 'xml');
  writeFileEnsured(path.join(xmlDir, 'shortcuts.xml'), renderShortcutsXml(cfg), dry);

  const hasAssistant = cfg.shortcuts.some((s) => !!s.assistantBII);
  if (hasAssistant) {
    writeFileEnsured(path.join(xmlDir, 'actions.xml'), renderActionsXml(cfg), dry);
  } else {
    log('no shortcuts have assistantBII set; skipping actions.xml');
  }

  const stringsPath = path.join(
    moduleDir,
    'src',
    'main',
    'res',
    'values',
    'strings.xml',
  );
  if (dry) {
    log(`(dry) would upsert ${stringsPath} with cross-shortcuts block`);
  } else if (upsertStringsXml(stringsPath, renderStringsXmlPartial(cfg))) {
    log(`patched ${stringsPath}`);
  }

  const manifestPath = path.join(moduleDir, 'src', 'main', 'AndroidManifest.xml');
  const edits = {
    ...manifestPatches(cfg),
    scheme: cfg.scheme,
  };
  if (dry) {
    log(`(dry) would patch ${manifestPath} with scheme + meta-data`);
  } else if (patchAndroidManifest(manifestPath, edits)) {
    log(`patched ${manifestPath}`);
  }
};

const main = (): void => {
  const opts = parseArgs();
  const cfg = loadConfig(opts.config);
  log(`Syncing ${cfg.shortcuts.length} shortcut(s) for "${cfg.appName}" (scheme: ${cfg.scheme})`);

  if (!opts.skipIos) generateIos(cfg, opts.root, opts.dryRun);
  if (!opts.skipAndroid) generateAndroid(cfg, opts.root, opts.dryRun);

  log('done.');
};

try {
  main();
} catch (e) {
  console.error(`[cross-shortcuts] error: ${(e as Error).message}`);
  process.exit(1);
}
