jest.dontMock('../oauthSettings');

const { buildOauthPayload, normalizeOauth } = require('../oauthSettings');

const google = { client_id: 'abc.apps.googleusercontent.com' };

describe('oauthSettings', () => {
  it('sends enabled: true for active providers', () => {
    expect(buildOauthPayload({ google: { enabled: true, ...google } }))
      .toEqual({ google: { enabled: true, ...google } });
  });

  it('keeps the settings of disabled providers', () => {
    expect(buildOauthPayload({ google: { enabled: false, ...google } }))
      .toEqual({ google: { enabled: false, ...google } });
  });

  it.each([
    ['apple', { client_id: ['com.app'] }],
    ['google', { client_id: 'abc' }],
    ['facebook', { appIds: ['1'] }],
    ['twitter', { consumer_key: 'k', consumer_secret: 's' }],
    ['vkontakte', { appIds: '1', appSecret: 's' }],
  ])('only changes enabled when %s is turned off', (provider, settings) => {
    const loaded = normalizeOauth({ [provider]: settings });
    loaded[provider].enabled = false;
    expect(buildOauthPayload(loaded)).toEqual({ [provider]: { enabled: false, ...settings } });
  });

  it.each([
    ['apple', { clientId: 'com.app' }],
    ['google', { clientId: 'abc' }],
    ['facebook', { appIds: ['1'], appSecret: 's' }],
  ])('keeps %s fields that the screen does not edit', (provider, settings) => {
    const loaded = normalizeOauth({ [provider]: settings });
    loaded[provider].enabled = false;
    expect(buildOauthPayload(loaded)[provider]).toMatchObject({ enabled: false, ...settings });
  });

  it('omits disabled providers that were never filled in', () => {
    expect(buildOauthPayload({ google: { enabled: false }, apple: { enabled: false, client_id: [] }, facebook: { enabled: false, appIds: [] } })).toEqual({});
  });

  it('only treats an explicit false as disabled when loading', () => {
    expect(normalizeOauth({ google, apple: { client_id: 'com.app' }, facebook: { enabled: false, appIds: ['1'] }, twitter: null }))
      .toEqual({
        google: { enabled: true, ...google },
        apple: { enabled: true, client_id: ['com.app'] },
        facebook: { enabled: false, appIds: ['1'] },
      });
  });

  it('round-trips a disabled provider back to enabled with its settings', () => {
    const loaded = normalizeOauth(buildOauthPayload({ google: { enabled: false, ...google } }));
    loaded.google.enabled = true;
    expect(buildOauthPayload(loaded)).toEqual({ google: { enabled: true, ...google } });
  });
});
