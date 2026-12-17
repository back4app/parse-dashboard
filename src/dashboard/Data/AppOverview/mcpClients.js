/**
 * The AI clients the MCP tab of the Connect modal has a setup for, and what
 * each setup is: a one-click link, a terminal command, a config file, or
 * several of them. Every setup starts the same local server
 * (`npx -y @back4app/mcp-server-back4app@latest`) and gives it the account key
 * in the BACK4APP_ACCOUNT_KEY variable, never as an argument: the server
 * prints its arguments to the client's log.
 *
 * The onboarding of back4app.com/mcp (back4app2-main-dashboard,
 * src/utils/mcpClients.ts) and the docs (/docs/mcp) list the same clients in
 * the same order: a change here is a change there.
 */

export const MCP_SERVER_NAME = 'back4app';
export const MCP_SERVER_PACKAGE = '@back4app/mcp-server-back4app@latest';
export const MCP_ACCOUNT_KEY_ENV = 'BACK4APP_ACCOUNT_KEY';

export const MCP_CLIENT_GROUPS = [
  { key: 'cli', label: 'CLI' },
  { key: 'ide', label: 'IDE and desktop' },
];

const DEFAULT_VERIFY = 'Restart the client and check that the back4app tools are listed.';

const args = () => ['-y', MCP_SERVER_PACKAGE];
const npx = windows => (windows ? 'npx.cmd' : 'npx');
const json = value => JSON.stringify(value, null, 2);
const shellCommand = () => `npx -y ${MCP_SERVER_PACKAGE}`;

// The entry most clients take: { command, args, env } under "mcpServers".
const stdioEntry = (accountKey, windows, extra = {}) => ({
  ...extra,
  command: npx(windows),
  args: args(),
  env: { [MCP_ACCOUNT_KEY_ENV]: accountKey },
});

const mcpServersJson = (accountKey, windows, extra) =>
  json({ mcpServers: { [MCP_SERVER_NAME]: stdioEntry(accountKey, windows, extra) } });

const jsonFile = (where, fileName, extra) => (accountKey, windows) => ({
  where,
  fileName,
  language: 'json',
  content: mcpServersJson(accountKey, windows, extra),
});

const tomlArgs = () =>
  `[${args()
    .map(arg => `"${arg}"`)
    .join(', ')}]`;

export const MCP_CLIENTS = [
  {
    key: 'claude-code',
    name: 'Claude Code',
    group: 'cli',
    icon: 'b4a-mcp-claude-code',
    command: accountKey =>
      // --env takes several values: an option has to stand between it and the server's name.
      `claude mcp add --scope user --env ${MCP_ACCOUNT_KEY_ENV}=${accountKey} --transport stdio ${MCP_SERVER_NAME} -- ${shellCommand()}`,
    file: jsonFile('In the root of your project', '.mcp.json'),
    verify: 'Run /mcp inside Claude Code.',
  },
  {
    key: 'codex',
    name: 'Codex',
    group: 'cli',
    icon: 'b4a-mcp-openai',
    command: accountKey =>
      `codex mcp add ${MCP_SERVER_NAME} --env ${MCP_ACCOUNT_KEY_ENV}=${accountKey} -- ${shellCommand()}`,
    file: (accountKey, windows) => ({
      where: 'In your home directory',
      fileName: '~/.codex/config.toml',
      language: 'plaintext',
      content: [
        `[mcp_servers.${MCP_SERVER_NAME}]`,
        `command = "${npx(windows)}"`,
        `args = ${tomlArgs()}`,
        '',
        `[mcp_servers.${MCP_SERVER_NAME}.env]`,
        `${MCP_ACCOUNT_KEY_ENV} = "${accountKey}"`,
      ].join('\n'),
    }),
    verify: 'Run /mcp inside Codex.',
  },
  {
    key: 'copilot-cli',
    name: 'GitHub Copilot CLI',
    group: 'cli',
    icon: 'b4a-mcp-github-copilot',
    command: accountKey =>
      `copilot mcp add ${MCP_SERVER_NAME} --env ${MCP_ACCOUNT_KEY_ENV}=${accountKey} -- ${shellCommand()}`,
    file: jsonFile('In your home directory', '~/.copilot/mcp-config.json', {
      type: 'local',
      tools: ['*'],
    }),
    verify: 'Run /mcp inside Copilot CLI.',
  },
  {
    key: 'gemini-cli',
    name: 'Gemini CLI',
    group: 'cli',
    icon: 'b4a-mcp-gemini',
    file: jsonFile('In your home directory', '~/.gemini/settings.json'),
    verify: 'Run /mcp inside Gemini CLI.',
  },
  {
    key: 'opencode',
    name: 'OpenCode',
    group: 'cli',
    icon: 'b4a-mcp-opencode',
    command: accountKey =>
      `opencode mcp add ${MCP_SERVER_NAME} --env ${MCP_ACCOUNT_KEY_ENV}=${accountKey} -- ${shellCommand()}`,
    file: (accountKey, windows) => ({
      where: 'In your OpenCode config',
      fileName: '~/.config/opencode/opencode.json',
      language: 'json',
      content: json({
        $schema: 'https://opencode.ai/config.json',
        mcp: {
          servers: {
            [MCP_SERVER_NAME]: {
              type: 'local',
              command: [npx(windows), ...args()],
              environment: { [MCP_ACCOUNT_KEY_ENV]: accountKey },
            },
          },
        },
      }),
    }),
  },
  {
    key: 'grok',
    name: 'Grok Build CLI',
    group: 'cli',
    file: (accountKey, windows) => ({
      where: 'In your home directory',
      fileName: '~/.grok/config.toml',
      language: 'plaintext',
      content: [
        `[mcp_servers.${MCP_SERVER_NAME}]`,
        `command = "${npx(windows)}"`,
        `args = ${tomlArgs()}`,
        `env = { ${MCP_ACCOUNT_KEY_ENV} = "${accountKey}" }`,
      ].join('\n'),
    }),
  },
  {
    key: 'factory',
    name: 'Factory (Droid)',
    group: 'cli',
    command: accountKey =>
      `droid mcp add ${MCP_SERVER_NAME} "${shellCommand()}" --env ${MCP_ACCOUNT_KEY_ENV}=${accountKey}`,
    file: jsonFile('In your home directory', '~/.factory/mcp.json', { type: 'stdio' }),
    verify: 'Run /mcp inside Droid.',
  },
  {
    key: 'cursor',
    name: 'Cursor',
    group: 'ide',
    icon: 'b4a-cursor-icon',
    deeplink: accountKey => {
      const config = btoa(JSON.stringify(stdioEntry(accountKey, false)));
      return `cursor://anysphere.cursor-deeplink/mcp/install?name=${MCP_SERVER_NAME}&config=${encodeURIComponent(
        config
      )}`;
    },
    file: jsonFile(
      'In your home directory (all projects), or .cursor/mcp.json in one project',
      '~/.cursor/mcp.json'
    ),
    verify: 'Open Cursor Settings > MCP and check that back4app is enabled.',
  },
  {
    key: 'vscode',
    name: 'VS Code',
    group: 'ide',
    icon: 'b4a-vscode-icon',
    deeplink: accountKey =>
      `vscode:mcp/install?${encodeURIComponent(
        JSON.stringify({ name: MCP_SERVER_NAME, ...stdioEntry(accountKey, false) })
      )}`,
    command: accountKey =>
      `code --add-mcp '${JSON.stringify({
        name: MCP_SERVER_NAME,
        ...stdioEntry(accountKey, false),
      })}'`,
    file: (accountKey, windows) => ({
      where: 'In the root of your project',
      fileName: '.vscode/mcp.json',
      language: 'json',
      content: json({
        servers: { [MCP_SERVER_NAME]: stdioEntry(accountKey, windows, { type: 'stdio' }) },
      }),
    }),
    verify: 'In Copilot Chat, switch to Agent mode, open Configure Tools and find the back4app tools.',
  },
  {
    key: 'antigravity',
    name: 'Antigravity',
    group: 'ide',
    command: accountKey =>
      `agy mcp add -e ${MCP_ACCOUNT_KEY_ENV}=${accountKey} ${MCP_SERVER_NAME} -- ${shellCommand()}`,
    file: jsonFile('In your home directory', '~/.gemini/config/mcp_config.json'),
    verify: 'Run /mcp inside Antigravity.',
  },
  {
    key: 'kiro',
    name: 'Kiro',
    group: 'ide',
    deeplink: accountKey =>
      `https://kiro.dev/launch/mcp/add?name=${MCP_SERVER_NAME}&config=${encodeURIComponent(
        JSON.stringify(stdioEntry(accountKey, false))
      )}`,
    file: jsonFile('In your home directory', '~/.kiro/settings/mcp.json'),
  },
  {
    key: 'devin',
    name: 'Devin Desktop (Windsurf)',
    group: 'ide',
    icon: 'b4a-windsurf-icon',
    file: jsonFile(
      'In your home directory (on Windows: %APPDATA%\\devin\\mcp_config.json)',
      '~/.config/devin/mcp_config.json'
    ),
  },
  {
    key: 'warp',
    name: 'Warp',
    group: 'ide',
    icon: 'b4a-mcp-warp',
    file: jsonFile('Paste it in Settings > Agents > MCP servers > + Add', 'MCP server'),
  },
  {
    key: 'claude-desktop',
    name: 'Claude Desktop',
    group: 'ide',
    icon: 'b4a-mcp-claude',
    file: jsonFile('Open Settings > Developer > Edit Config', 'claude_desktop_config.json'),
    verify: 'Restart Claude Desktop and check that the back4app tools are listed.',
  },
  {
    key: 'cline',
    name: 'Cline',
    group: 'ide',
    icon: 'b4a-mcp-cline',
    file: jsonFile(
      'Open the MCP Servers icon in Cline, then Configure MCP Servers',
      'cline_mcp_settings.json'
    ),
  },
  {
    key: 'other',
    name: 'Other',
    group: 'ide',
    file: jsonFile("In your client's MCP configuration", 'mcp.json'),
  },
];

export const DEFAULT_MCP_CLIENT = 'claude-code';

/**
 * The setup of one client with the account key filled in. `windows` only
 * changes the config file (npx.cmd in place of npx).
 */
export const getMcpClientSetup = (clientKey, accountKey, windows = false) => {
  const client = MCP_CLIENTS.find(({ key }) => key === clientKey) || MCP_CLIENTS[0];
  return {
    key: client.key,
    name: client.name,
    deeplink: client.deeplink ? client.deeplink(accountKey) : null,
    command: client.command ? client.command(accountKey) : null,
    file: client.file(accountKey, windows),
    verify: client.verify || DEFAULT_VERIFY,
  };
};
