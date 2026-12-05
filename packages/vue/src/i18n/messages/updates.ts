import { params } from '@nanostores/i18n'

export const updatesMessageDefaults = {
  upToDate: 'Onnich is up to date',
  windowTitle: 'Software Update',
  checking: 'Checking for updates…',
  available: params('Onnich {version} is available'),
  currentVersion: params('You have version {version}.'),
  whatsNew: 'What’s new',
  noNotes: 'This release has no release notes.',
  fullReleaseNotes: 'Full release notes',
  later: 'Later',
  install: 'Install Update',
  installAndRestart: 'Install and Restart',
  retry: 'Try Again',
  downloadProgress: params('{percent}% · {downloaded} of {total}'),
  downloadProgressUnknown: params('{downloaded} downloaded'),
  installing: 'Installing…',
  installed: params('Onnich {version} is installed'),
  restartToFinish: 'Restart Onnich to start using the new version.',
  restartNow: 'Restart Now',
  downloadFailed: params('Could not download the update: {error}'),
  installFailed: params('Could not install the update: {error}'),
  restartFailed: params('Could not restart Onnich: {error}'),
  unavailable: 'Updates are not available yet. Publish a signed release with latest.json first.',
  checkFailed: params('Could not check for updates: {error}'),
  webUpdateReady: 'A new version of Onnich is ready',
  reload: 'Reload',
  settingsSection: 'Updates',
  checkOnStartup: 'Check for updates automatically',
  checkOnStartupDescription:
    'Looks for a new version shortly after the desktop app opens and every six hours while it stays open, and downloads it. Check for Updates in the menu still runs when this is off.',
  channel: 'Update channel',
  channelDescription:
    'Nightly builds come from the newest code every night and can break. Switching back to Stable installs the current stable release at the next check.',
  channelStable: 'Stable',
  channelNightly: 'Nightly',
  // Check for Updates… as toasts (src/app/forevector/update-flow).
  upToDateTitle: 'You’re up to date!',
  upToDateDescription: 'You’re running the latest version of Onnich.',
  checkFailedTitle: 'Onnich couldn’t check for updates',
  checkFailedAppMenu: params(
    '{error}. Check your internet connection and try again from the Onnich menu.'
  ),
  checkFailedHelpMenu: params(
    '{error}. Check your internet connection and try again from the Help menu.'
  ),
  downloading: 'Downloading update…',
  downloadStarting: 'Starting…',
  downloadingVersion: params('Downloading Onnich {version}'),
  hideDownload: 'Hide. The update keeps downloading',
  downloadFailedTitle: 'Couldn’t download the update',
  downloadFailedHint: 'Check your internet connection, then try again.',
  retryDownload: 'Retry',
  readyTitle: 'Ready — restart to update',
  readyVersion: params('Onnich {version}'),
  seeChanges: 'See changes',
  restart: 'Restart',
  laterTomorrow: params('Later. Onnich {version} waits until tomorrow'),
  restartIntoUpdateFailed: 'Onnich couldn’t restart into the update',
  manualInstallTitle: params('Install Onnich {version} to keep it updated'),
  manualInstallHint:
    'Onnich can’t update itself from its current location. Drag Onnich into your Applications folder and open it from there, then updates install on their own.',
  manualInstallHintOther:
    'Onnich can’t update itself where it is installed. Download the new version and install it, then updates install on their own.',
  manualInstallDownload: params('Download {version}')
} as const
