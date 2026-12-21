jest.dontMock('../../dashboard/Data/AppOverview/connectKeys');

const { fillKeys } = require('../../dashboard/Data/AppOverview/connectKeys');

const app = {
  applicationId: 'app-id-1',
  javascriptKey: 'js-key-1',
  clientKey: 'client-key-1',
  restKey: 'rest-key-1',
  masterKey: 'master-key-1',
};

describe('fillKeys', () => {
  it('puts the app keys in place of the placeholders', () => {
    expect(fillKeys('Parse.initialize("APP_ID", "JS_KEY");', app)).toBe('Parse.initialize("app-id-1", "js-key-1");');
    expect(fillKeys('clientKey: "CLIENT_KEY"', app)).toBe('clientKey: "client-key-1"');
    expect(fillKeys('X-Parse-REST-API-Key: REST_API_KEY', app)).toBe('X-Parse-REST-API-Key: rest-key-1');
  });

  it('never writes the master key', () => {
    const out = fillKeys('ParseClient::initialize(\'APP_ID\', \'REST_KEY\', \'MASTER_KEY\');', app);
    expect(out).toBe('ParseClient::initialize(\'app-id-1\', \'rest-key-1\', \'MASTER_KEY\');');
    expect(out).not.toContain('master-key-1');
  });

  it('keeps a placeholder when the app has no such key, and leaves other words alone', () => {
    expect(fillKeys('"JS_KEY" OBJECT_ID MY_APP_ID', { applicationId: 'x' })).toBe('"JS_KEY" OBJECT_ID MY_APP_ID');
  });

  it('does not treat $ in a key as a replacement pattern', () => {
    expect(fillKeys('APP_ID', { applicationId: 'a$&b' })).toBe('a$&b');
  });

  it('returns the content unchanged without an app', () => {
    expect(fillKeys('APP_ID', undefined)).toBe('APP_ID');
  });
});
