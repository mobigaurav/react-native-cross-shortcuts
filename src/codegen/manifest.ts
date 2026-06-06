/**
 * Minimal in-place patchers for Info.plist (NSUserActivityTypes) and
 * AndroidManifest.xml (custom scheme intent-filter + shortcuts metadata).
 *
 * These deliberately avoid heavyweight XML libs so the package has zero
 * runtime deps. They're idempotent and safe to re-run.
 */
import * as fs from 'fs';

// ------------------------------------------------------------------ //
// Info.plist — add NSUserActivityTypes array if missing
// ------------------------------------------------------------------ //

export const patchInfoPlist = (filePath: string, activityTypes: string[]): boolean => {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Info.plist not found at ${filePath}`);
  }
  const original = fs.readFileSync(filePath, 'utf8');

  const block = `\t<key>NSUserActivityTypes</key>\n\t<array>\n${activityTypes
    .map((t) => `\t\t<string>${t}</string>`)
    .join('\n')}\n\t</array>`;

  if (original.includes('<key>NSUserActivityTypes</key>')) {
    // Replace the existing array contents with the freshly-generated one.
    const updated = original.replace(
      /<key>NSUserActivityTypes<\/key>\s*<array>[\s\S]*?<\/array>/,
      `<key>NSUserActivityTypes</key>\n\t<array>\n${activityTypes
        .map((t) => `\t\t<string>${t}</string>`)
        .join('\n')}\n\t</array>`,
    );
    if (updated === original) return false;
    fs.writeFileSync(filePath, updated);
    return true;
  }

  // Insert just before the final `</dict>` of the root dictionary.
  const inserted = original.replace(/(\s*)<\/dict>\s*<\/plist>\s*$/, `\n${block}\n</dict>\n</plist>\n`);
  if (inserted === original) {
    throw new Error(`Could not locate root </dict> in ${filePath}`);
  }
  fs.writeFileSync(filePath, inserted);
  return true;
};

// ------------------------------------------------------------------ //
// AndroidManifest.xml — add scheme intent-filter + shortcuts metadata
// ------------------------------------------------------------------ //

export interface ManifestEdits {
  schemeIntentFilter: string;
  metadata: string;
  /** Custom scheme — used to detect existing entries. */
  scheme: string;
}

export const patchAndroidManifest = (filePath: string, edits: ManifestEdits): boolean => {
  if (!fs.existsSync(filePath)) {
    throw new Error(`AndroidManifest.xml not found at ${filePath}`);
  }
  let xml = fs.readFileSync(filePath, 'utf8');
  let dirty = false;

  // 1) Insert the custom-scheme intent filter inside MainActivity if missing.
  const schemeMarker = `android:scheme="${edits.scheme}"`;
  if (!xml.includes(schemeMarker)) {
    xml = xml.replace(
      /(<activity[^>]*android:name="\.MainActivity"[\s\S]*?)(<\/activity>)/,
      `$1${edits.schemeIntentFilter}\n      $2`,
    );
    dirty = true;
  }

  // 2) Insert the shortcuts/actions meta-data inside MainActivity if missing.
  if (!xml.includes('android.app.shortcuts')) {
    xml = xml.replace(
      /(<activity[^>]*android:name="\.MainActivity"[\s\S]*?)(<\/activity>)/,
      `$1${edits.metadata}\n      $2`,
    );
    dirty = true;
  }

  if (dirty) fs.writeFileSync(filePath, xml);
  return dirty;
};

// ------------------------------------------------------------------ //
// strings.xml — append shortcut label entries idempotently
// ------------------------------------------------------------------ //

export const upsertStringsXml = (filePath: string, partial: string): boolean => {
  if (!fs.existsSync(filePath)) {
    throw new Error(`strings.xml not found at ${filePath}`);
  }
  let xml = fs.readFileSync(filePath, 'utf8');

  // Strip any previous block we generated.
  xml = xml.replace(
    /\n\s*<!-- BEGIN cross-shortcuts -->[\s\S]*?<!-- END cross-shortcuts -->\n?/,
    '',
  );

  const block = `\n    <!-- BEGIN cross-shortcuts -->\n${partial}\n    <!-- END cross-shortcuts -->\n`;
  const updated = xml.replace(/<\/resources>\s*$/, `${block}</resources>\n`);
  if (updated === xml) {
    throw new Error(`Could not locate </resources> in ${filePath}`);
  }
  fs.writeFileSync(filePath, updated);
  return true;
};
