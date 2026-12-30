const PROVIDER_FIELDS = {
  apple: ['client_id'],
  google: ['client_id'],
  facebook: ['appIds'],
  twitter: ['consumer_key', 'consumer_secret'],
  vkontakte: ['appIds', 'appSecret'],
};

function normalizeValue(val) {
  return val === '' || val === undefined ? null : val;
}

function isEmpty(val) {
  return val === null || val === '' || (Array.isArray(val) && val.length === 0);
}

// Apple client_id is stored as an array of Bundle IDs. Older apps may still
// have a single string saved, so normalize it to an array.
export function toAppleClientIds(clientId) {
  if (Array.isArray(clientId)) {
    return clientId;
  }
  if (typeof clientId === 'string' && clientId.trim() !== '') {
    return [clientId.trim()];
  }
  return [];
}

// Providers saved before `enabled` was stored were always active, so only an
// explicit `false` means disabled.
export function normalizeOauth(oauth) {
  const normalized = {};
  for (const [provider, config] of Object.entries(oauth || {})) {
    if (!config) {
      continue;
    }
    normalized[provider] = { ...config, enabled: config.enabled !== false };
  }
  if (normalized.apple) {
    normalized.apple.client_id = toAppleClientIds(normalized.apple.client_id);
  }
  return normalized;
}

// Disabled providers are sent with `enabled: false` and their settings, so that
// turning a provider off does not erase its configuration. Fields this screen
// does not edit (e.g. `clientId`, `appSecret`) are sent back unchanged.
export function buildOauthPayload(oauth) {
  const payload = {};
  for (const [provider, config] of Object.entries(oauth || {})) {
    if (!config) {
      continue;
    }
    const { enabled: enabledFlag, ...settings } = config;
    const enabled = enabledFlag !== false;
    for (const field of PROVIDER_FIELDS[provider] || []) {
      settings[field] = normalizeValue(settings[field]);
    }
    if (provider === 'apple') {
      const ids = toAppleClientIds(settings.client_id);
      settings.client_id = ids.length ? ids : null;
    }
    // Turned on and off again without being filled in: nothing to keep.
    if (!enabled && Object.values(settings).every(isEmpty)) {
      continue;
    }
    payload[provider] = { enabled, ...settings };
  }
  return payload;
}
