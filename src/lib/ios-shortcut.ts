const OFFICIAL_ICLOUD_SHORTCUT_REGEX =
  /^https:\/\/(?:www\.)?icloud\.com\/shortcuts\/([a-zA-Z0-9]{16,64})\/?$/;

const PLACEHOLDER_ID_REGEX = /^(?:0+|1+|a+|x+|(?:test|example|placeholder).*|seu[-_]?id.*)$/i;

export const SHORTCUT_API_ENDPOINT = "https://trackfoundry.vmclash78.workers.dev/api/shortcut";
export const IOS_SHORTCUT_NAME = "TrackFoundry";
export const DEFAULT_IOS_SHORTCUT_URL =
  "https://www.icloud.com/shortcuts/7fbd0d6db49c45538fe3527f69b82e65";

/**
 * Opens a shortcut that has already been installed on an Apple device.
 * Installation itself must use the signed iCloud link issued by Apple.
 */
export function getIosShortcutRunUrl(name = IOS_SHORTCUT_NAME): string {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}`;
}

/**
 * Validates and normalizes a published Apple Shortcuts iCloud link.
 * Rejects empty, non-HTTPS, non-iCloud, or placeholder URLs so the UI never
 * presents a fabricated or unverified installation target.
 */
export function parseOfficialIcloudShortcutUrl(value: string | undefined | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;

  const match = OFFICIAL_ICLOUD_SHORTCUT_REGEX.exec(trimmed);
  const shortcutId = match?.[1];
  if (!shortcutId || PLACEHOLDER_ID_REGEX.test(shortcutId)) {
    return null;
  }

  return `https://www.icloud.com/shortcuts/${shortcutId}`;
}

export function getOfficialIosShortcutUrl(): string {
  const raw = import.meta.env["VITE_IOS_SHORTCUT_URL"] as string | undefined;
  return parseOfficialIcloudShortcutUrl(raw) ?? DEFAULT_IOS_SHORTCUT_URL;
}
