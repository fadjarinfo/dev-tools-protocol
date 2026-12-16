// config.js
export default {
  browser: {
    path: "D:\\thorium\\BIN\\thorium.exe",
    port: 9222
  },
  paths: {
    plugins: [
      './src/plugins/ReadPlugin.js',
      './src/plugins/AutomatePlugin.js'
    ],
    scenarios: [
      './src/scenarios',
      'D:\\shared\\browser-scenarios'
    ]
  },
  globalConfig: {
    outputFormat: 'json',
    maxNodes: 1000
  }
};