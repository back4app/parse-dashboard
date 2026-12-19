/*
 * Builds the logs explorer test page, and the whole dashboard beside it as a
 * compile check. The page calls the host it is served from: never production.
 *
 *   OUT=/some/dir npx webpack --config testing/logsHarness/webpack.config.js
 */
const path = require('path');
const webpack = require('webpack');
const configuration = require('../../webpack/base.config.js');

configuration.mode = 'development';
configuration.devtool = false;
configuration.entry = {
  logsHarness: path.join(__dirname, 'index.js'),
  dashboard: './dashboard/index.js',
};
configuration.output.path = path.resolve(process.env.OUT || './testing/logsHarness/dist', 'bundles');
configuration.output.filename = '[name].bundle.js';
configuration.output.clean = false;

configuration.plugins = configuration.plugins.filter(p => !(p instanceof webpack.DefinePlugin));
configuration.plugins.push(
  new webpack.DefinePlugin({
    'process.env': { version: JSON.stringify('harness'), BACKEND_URL: JSON.stringify(''), BUILD_TIMESTAMP: JSON.stringify('harness') },
    b4aSettings: JSON.stringify({ BACK4APP_API_PATH: '' }),
  }),
  new webpack.NormalModuleReplacementPlugin(/amplitudeEvents(\.js)?$/, path.join(__dirname, 'noAnalytics.js'))
);

module.exports = configuration;
