jest.dontMock('../../dashboard/Data/AppOverview/mcpClients');

const fs = require('fs');
const path = require('path');

const {
  DEFAULT_MCP_CLIENT,
  MCP_CLIENTS,
  MCP_CLIENT_GROUPS,
  MCP_SERVER_PACKAGE,
  getMcpClientSetup,
} = require('../../dashboard/Data/AppOverview/mcpClients');

const KEY = 'testAccountKey123';

describe('mcpClients', () => {
  it('has a setup with the account key for every client', () => {
    const groups = MCP_CLIENT_GROUPS.map(({ key }) => key);
    const keys = MCP_CLIENTS.map(({ key }) => key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain(DEFAULT_MCP_CLIENT);

    MCP_CLIENTS.forEach(client => {
      expect(groups).toContain(client.group);
      const setup = getMcpClientSetup(client.key, KEY);
      expect(setup.file.content).toContain(KEY);
      expect(setup.file.content).toContain(MCP_SERVER_PACKAGE);
      expect(setup.file.content).toContain('BACK4APP_ACCOUNT_KEY');
      if (setup.command) {
        expect(setup.command).toContain(`BACK4APP_ACCOUNT_KEY${client.key === 'vscode' ? '":"' : '='}${KEY}`);
        expect(setup.command).toContain(MCP_SERVER_PACKAGE);
      }
    });
  });

  it('never passes the account key as an argument of the server', () => {
    MCP_CLIENTS.forEach(client => {
      const setup = getMcpClientSetup(client.key, KEY);
      [setup.command, setup.file.content].forEach(text => {
        expect(text || '').not.toContain('--account-key');
      });
    });
  });

  it('writes valid JSON config files, with npx.cmd on Windows', () => {
    MCP_CLIENTS.forEach(client => {
      const { file } = getMcpClientSetup(client.key, KEY, true);
      expect(file.content).toContain('npx.cmd');
      expect(getMcpClientSetup(client.key, KEY).file.content).not.toContain('npx.cmd');
      if (file.language === 'json') {
        expect(() => JSON.parse(file.content)).not.toThrow();
      }
    });
  });

  it('builds one-click links that carry the server entry', () => {
    const cursor = new URL(getMcpClientSetup('cursor', KEY).deeplink);
    expect(cursor.searchParams.get('name')).toBe('back4app');
    expect(JSON.parse(atob(cursor.searchParams.get('config')))).toEqual({
      command: 'npx',
      args: ['-y', MCP_SERVER_PACKAGE],
      env: { BACK4APP_ACCOUNT_KEY: KEY },
    });

    const vscode = getMcpClientSetup('vscode', KEY).deeplink;
    expect(vscode.startsWith('vscode:mcp/install?')).toBe(true);
    expect(JSON.parse(decodeURIComponent(vscode.split('?')[1])).name).toBe('back4app');

    const kiro = new URL(getMcpClientSetup('kiro', KEY).deeplink);
    expect(JSON.parse(kiro.searchParams.get('config')).env.BACK4APP_ACCOUNT_KEY).toBe(KEY);
  });

  it('has a logo file for every client, with no script and no external reference', () => {
    const logos = path.join(__dirname, '../../dashboard/Data/AppOverview/mcpLogos');
    MCP_CLIENTS.forEach(client => {
      const svg = fs.readFileSync(path.join(logos, `${client.key}.svg`), 'utf8');
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).toContain('viewBox=');
      expect(svg).not.toMatch(/<script|<foreignObject|<image|\son[a-z]+=|javascript:|href="(?!#)|url\((?!#)/i);
    });
  });
});
