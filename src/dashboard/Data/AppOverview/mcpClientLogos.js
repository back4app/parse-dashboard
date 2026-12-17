/**
 * The logo of each client of mcpClients.js, by client key, as a data URI for an <img>.
 *
 * The files in mcpLogos/ are the brands' own logos, taken from the LobeHub icons
 * (@lobehub/icons-static-svg 1.107.0, MIT) and svgl (svgl.app) libraries, and from
 * Factory's site. They are their owners' trademarks, shown to name the client. They were
 * cleaned (no script, no external reference, no title) and minified with svgo, and the
 * black ones were made white for the dark background. To change one, replace its file.
 *
 * An <img> and not inline SVG, so each logo keeps its colours and its own gradient ids.
 * Not in the icon sprite (src/icons): the sprite drops colours (noFill), and its file
 * name has no hash, so a browser can keep an old copy without the new icons.
 */
import claudeCode from './mcpLogos/claude-code.svg?raw';
import codex from './mcpLogos/codex.svg?raw';
import copilotCli from './mcpLogos/copilot-cli.svg?raw';
import geminiCli from './mcpLogos/gemini-cli.svg?raw';
import opencode from './mcpLogos/opencode.svg?raw';
import grok from './mcpLogos/grok.svg?raw';
import factory from './mcpLogos/factory.svg?raw';
import cursor from './mcpLogos/cursor.svg?raw';
import vscode from './mcpLogos/vscode.svg?raw';
import antigravity from './mcpLogos/antigravity.svg?raw';
import kiro from './mcpLogos/kiro.svg?raw';
import devin from './mcpLogos/devin.svg?raw';
import warp from './mcpLogos/warp.svg?raw';
import claudeDesktop from './mcpLogos/claude-desktop.svg?raw';
import cline from './mcpLogos/cline.svg?raw';
import other from './mcpLogos/other.svg?raw';

const dataUri = svg => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;

export const MCP_CLIENT_LOGOS = {
  'claude-code': dataUri(claudeCode),
  codex: dataUri(codex),
  'copilot-cli': dataUri(copilotCli),
  'gemini-cli': dataUri(geminiCli),
  opencode: dataUri(opencode),
  grok: dataUri(grok),
  factory: dataUri(factory),
  cursor: dataUri(cursor),
  vscode: dataUri(vscode),
  antigravity: dataUri(antigravity),
  kiro: dataUri(kiro),
  devin: dataUri(devin),
  warp: dataUri(warp),
  'claude-desktop': dataUri(claudeDesktop),
  cline: dataUri(cline),
  other: dataUri(other),
};
