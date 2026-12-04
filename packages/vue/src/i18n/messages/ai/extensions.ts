import { params } from '@nanostores/i18n'

/**
 * Forevector: what every agent shares: skills from more places (the team's, Codex's, Cursor's and
 * the design skills the app ships) in Settings › Skills, and MCP servers that run on this
 * computer in Settings › MCP.
 */
export const aiExtensionsMessageDefaults = {
  /** Settings › Skills: the group of skills shared with the open file's project. */
  teamSource: 'Team',
  codexSource: 'Codex skills',
  cursorSource: 'Cursor skills',
  /** The design skills that come with the app. */
  builtinSource: 'Built-in design skills',
  teamEmpty: 'No team skills yet. Open a skill and share it with your team.',
  /** A skill's details: the row that shares it with the project. */
  teamRow: 'Team',
  share: 'Share with team',
  unshare: 'Stop sharing',
  shareDescription:
    'Everyone in this file’s project gets it in / and their agents get it as a prompt.',
  sharedDescription: 'Shared with this file’s project. Stopping removes it for everyone.',
  shareViewer: 'Only editors of this file’s project can share skills.',
  shareNoTeam: 'Open a file in a team project to share skills.',
  shareTooLarge: 'This skill is larger than 64 KB, too large to share.',
  shared: 'Shared with your team.',
  /** Shared without some files, named, that were too large. */
  sharedSkipped: params('Shared. Left out as too large: {files}.'),

  /** Settings › MCP: servers that run on this computer from a command. */
  stdioTitle: 'Servers on this computer',
  stdioDescription:
    'MCP servers that run here from a command, such as npx. Models you connect with an API key can use their tools.',
  stdioAdd: 'Add server',
  stdioNone: 'No servers yet.',
  /** A server whose command line was changed or never allowed. */
  stdioNeedsApproval: 'Needs approval',
  stdioAddTitle: 'Add MCP server',
  stdioEditTitle: 'Edit MCP server',
  stdioName: 'Name',
  stdioNameProblem: 'Enter a name no other server has.',
  stdioCommand: 'Command',
  stdioCommandHint:
    'npx, uvx, node, python3, docker or another launcher, or the full path to a program.',
  stdioCommandMissing: 'Enter the program that starts the server.',
  stdioArgs: 'Arguments',
  stdioArgsHint: 'Separated by spaces. Put quotes around an argument with a space in it.',
  stdioArgsQuote: 'An argument has a quote that is never closed.',
  stdioEnv: 'Environment variables',
  stdioEnvHint: 'NAME=value, one per line. They stay on this computer.',
  /** Editing a server: its variables' names, kept unless new ones are entered. */
  stdioEnvKeep: params('Leave empty to keep {names}.'),
  stdioEnvName: params('“{name}” is not a variable name.'),
  stdioEnabled: 'Use this server',
  stdioContinue: 'Continue',
  stdioApproveTitle: 'Allow this command to run?',
  stdioApproveDescription:
    'Tomadora starts this program when a model needs its tools, with your access to this computer. Allow it only if you trust it.',
  /** Under the command line: the variables it runs with, by name. */
  stdioApproveVariables: params('With {names} set.'),
  stdioAllow: 'Allow',
  stdioBack: 'Back',
  stdioRemove: 'Remove server'
}
