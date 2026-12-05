import { count, params } from '@nanostores/i18n'

/**
 * Connecting AI (the rows the first run, Settings > AI and the agent chat share), the
 * Settings > AI page laid out as Aura's Agents, and the composer's model picker.
 */
export const aiConnectMessageDefaults = {
  /** The composer's button while no agent or model is set up yet. */
  setUpAgent: 'Set up an agent',
  setUpAgentHint: 'No agent set up yet.',
  sectionComputer: 'On this computer',
  sectionAgents: 'Agents',
  sectionKeys: 'With an API key',
  sectionNetwork: 'On your network',
  moreProviders: 'More providers',
  noteSignedIn: 'Signed in',
  noteConnect: 'Connect',
  noteSignIn: 'Sign in',
  noteWaiting: 'Waiting…',
  noteConnected: 'Connected',
  noteNotInstalled: 'Not installed',
  noteNeedsReinstall: 'Needs reinstall',
  noteDidntFinish: 'Didn’t finish',
  noteAddKey: 'Add key',
  noteLooking: 'Looking…',
  serverLocal: 'Local model or company server',
  serverLocalNote: 'Ollama, LM Studio, any OpenAI-style server',
  serverCompany: 'Company model server',
  serverCompanyNote: 'Any OpenAI-style server it can reach',
  desktopAgents: 'Agents on your computer',
  desktopAgentsNote: 'In the desktop app',
  pairAgent: 'Pair a terminal agent with this tab',
  pairAgentNote: 'Copy setup',
  useKey: 'Use an API key',
  moreOptions: 'More options in Settings',
  waitingFor: params('Finish signing in to {name} in your browser.'),
  keyTitle: params('{name} API key'),
  keyDescription: params('Paste a key from your {name} account. It stays on this device.'),
  keyLabel: 'API key',
  keyNote: 'Onnich checks it with one short request, then keeps it in this computer’s keychain.',
  checking: 'Checking…',
  keyFailedAuth: params('{name} didn’t accept this key. Check it and try again.'),
  keyFailedNetwork: params('Can’t reach {name}. Check your connection and try again.'),
  keyFailed: 'This couldn’t be checked. Try again.',
  saveFailed: 'It connected but couldn’t be saved. Try again.',
  serverDescription: 'Any server that speaks the OpenAI API: Ollama, LM Studio, or your company’s.',
  serverAddress: 'Address',
  serverModel: 'Model',
  serverModelPlaceholder: 'Model name, such as llama3.2',
  serverKey: 'API key, if it asks for one',
  serverFailed: 'Can’t reach that server. Check the address and that it’s running.',
  missingNotInstalled: params('{name} isn’t installed.'),
  missingBroken: params('{name} is installed but won’t run. It needs reinstalling.'),
  missingNote: params(
    'Run it in your terminal, then come back here. You can also set {name} up later.'
  ),
  signInFailed: params('{name} didn’t finish signing in. Choose {name} to try again.'),
  chatTitle: 'Connect AI to start',
  chatDescription: 'Pick what works on the canvas with you. Sign-ins and keys stay on this device.',
  pageIntro:
    'What works on your canvas when you ask, and how. Sign-ins and keys stay on this device.',
  tabsLabel: 'Agents and models',
  tabKeys: 'API keys',
  tabServer: 'Local server',
  authentication: 'Authentication',
  methodSubscription: 'Subscription',
  methodKey: 'API key',
  methodGroup: params('{name} authentication'),
  statusSignedInAs: params('Signed in as {account}.'),
  statusSignedIn: 'Signed in.',
  statusSignedOut: 'Not signed in.',
  statusNoLogin: params('{name} signs in on its own, the first time it works on the canvas.'),
  statusNotInstalled: params('{name} isn’t installed on this computer.'),
  statusWaiting: 'Finish signing in in your browser…',
  signInBrowser: 'Sign in with your browser',
  askFirst: 'Ask this agent first',
  askFirstDescription: params(
    'New chats on the canvas start with {name}. Switch any time from the chat’s model menu.'
  ),
  howItEdits: 'How it edits',
  howItEditsDescription:
    'Live shows its edits as it makes them, and you can undo a whole run. Suggestions wait for you to accept each change. Own copy works apart and lands after you review it.',
  terminalTitle: 'Connect a terminal agent',
  terminalDescription:
    'Add Onnich to an agent once. It can then design here whenever Onnich is open.',
  terminalClaudeCode: 'Run this in a terminal. It adds Onnich for all your projects.',
  terminalCodex: 'Run this in a terminal. It adds Onnich to Codex.',
  terminalCodexExec: params('For {command}, add this so it can make changes without asking.'),
  terminalOther: 'Other MCP client',
  terminalOtherDescription: 'Add this to the client’s MCP settings.',
  terminalTemporary:
    'Move Onnich to Applications first: this path stops working when the app quits.',
  terminalReady: 'Ready: agents work in this window.',
  terminalNotConnected: 'This window isn’t connected to the MCP server yet.',
  terminalTaken: 'Agents work in another Onnich window.',
  terminalServerOff: 'The MCP server is off, so agents can’t reach Onnich.',
  terminalConnect: 'Connect this window',
  terminalStart: 'Start MCP server',
  /** One-click connect, which writes another app's MCP settings after a preview. */
  connectFileNote: params(
    'Or let Onnich add itself to the settings file of {name}. You see the change first.'
  ),
  connectDesktopNote: params(
    'Onnich adds itself to the settings file of {name}. You see the change first.'
  ),
  connectCursorNote: params('Opens {name}, which asks you to confirm adding Onnich.'),
  connectRunNote: 'Or let Onnich run the command for you.',
  connectOpen: 'Connect…',
  connectRunForMe: 'Run for me…',
  connectHeading: params('Add Onnich to {name}'),
  connectDescription:
    'Onnich writes this change to the file below and keeps a copy of the old file beside it.',
  connectFile: 'File',
  connectNewFile: 'This file doesn’t exist yet. Onnich creates it.',
  connectUnchanged: params('{name} already has Onnich. There is nothing to change.'),
  connectApprove: 'Approve Onnich’s tools',
  connectApproveDescription: params(
    '{name} runs Onnich’s tools without asking each time. When off, it asks first.'
  ),
  connectUnchangedLines: count({
    one: '{count} unchanged line',
    many: '{count} unchanged lines'
  }),
  connectChange: 'Change',
  connectHidden: 'Other servers’ keys and tokens are hidden here. The file keeps them.',
  connectFailed: 'Onnich couldn’t change the file',
  connectMalformed: params(
    'This file isn’t valid {format}, so Onnich left it alone. Fix it, or use the command instead.'
  ),
  connectUnsafe: params(
    '{name} lists Onnich in a form Onnich can’t change safely. Use the command instead.'
  ),
  connectDone: params('Added to {name}. Restart it to load Onnich.'),
  connectBackup: params('The old file is kept as {path}.'),
  connectCursorDescription: params(
    '{name} opens and asks you to confirm this server. Onnich writes no file.'
  ),
  connectCursorOpen: params('Open {name}'),
  connectCursorOpened: params(
    '{name} should now ask you to confirm. If it didn’t open, check that it is installed.'
  ),
  connectRunDescription: 'Onnich runs this command once, as you would in a terminal.',
  connectRunReplaceDescription: params(
    'Onnich runs these commands once, in order, as you would in a terminal. Removing its entry under an old name first keeps {name} from listing it twice.'
  ),
  connectRun: 'Run',
  connectRunning: 'Running…',
  connectRunDone: params('Added to {name}. New sessions load Onnich.'),
  connectRunFailed: params('{name} stopped with an error. What it said is below.'),
  lookAgain: 'Look again',
  lookAgainDescription:
    'Onnich checks this computer for coding agents when it starts. Installed one since? Look again.',
  onboarding: 'Onboarding',
  onboardingDescription: 'Walk through connecting your agents again.',
  replaySetup: 'Replay setup',
  lookingForAgents: 'Looking for coding agents on this computer…',
  advancedModels: 'Models by hand',
  chooseModel: 'Choose model',
  changeModel: params('Change agent ({name})'),
  searchModels: 'Search models',
  noModels: 'No models found.',
  useCustom: params('Use {id}'),
  addModels: 'Add models',
  addModelsDescription: 'Choose the models available in the model menu.',
  filterModels: 'Filter models',
  effort: 'Effort',
  edit: 'Edit',
  cycleEffort: 'Cycle effort',
  modelSwitched: params('Model: {name}'),
  switchFailed: 'Couldn’t switch the model.'
}
