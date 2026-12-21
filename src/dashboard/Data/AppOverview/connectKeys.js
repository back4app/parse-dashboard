// Placeholders in the Connect snippets and the app key that replaces each one.
// MASTER_KEY stays a placeholder: it bypasses every permission, so it is never
// written into code meant to be pasted somewhere.
export const SNIPPET_KEYS = {
  APP_ID: 'applicationId',
  JS_KEY: 'javascriptKey',
  CLIENT_KEY: 'clientKey',
  REST_API_KEY: 'restKey',
  REST_KEY: 'restKey',
};

const PLACEHOLDER = new RegExp(`\\b(${Object.keys(SNIPPET_KEYS).join('|')})\\b`, 'g');

// The snippet with this app's keys in place of the placeholders. A key the app
// doesn't have keeps its placeholder.
export function fillKeys(content, app) {
  if (!content || !app) {
    return content;
  }
  return content.replace(PLACEHOLDER, placeholder => app[SNIPPET_KEYS[placeholder]] || placeholder);
}
