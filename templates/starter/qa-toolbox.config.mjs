export default {
  lang: 'zh-CN',
  mode: 'fullstack',
  testDir: './tests',
  targets: [
    {
      id: 'app',
      name: 'Client App / H5',
      framework: 'auto',
      rootDir: '../frontend-app/src',
      baseUrl: process.env.E2E_APP_BASE_URL || 'http://localhost:3000',
      apiBaseUrl: process.env.E2E_APP_API_BASE_URL || 'http://localhost:8080/api',
    },
    // Add admin or secondary targets for multi-end cross verification:
    // {
    //   id: 'admin',
    //   name: 'Admin Console',
    //   framework: 'vue3',
    //   rootDir: '../admin-web/src',
    //   baseUrl: process.env.E2E_ADMIN_BASE_URL || 'http://localhost:3100',
    // },
  ],
  networkSentinel: {
    enabled: true,
    successCodes: [0, 200],
    codeField: 'code',
    messageField: 'msg',
    slowApiMs: 3000,
    ignoreUrlPatterns: ['/favicon\\.ico', '\\.(?:png|jpe?g|gif|webp|svg|woff2?|css|js|map)(?:\\?|$)'],
    ignoreStatuses: [],
    failOnSlow: false,
  },
  domAudit: {
    fallbackImagePatterns: [],
    viewports: [1440, 480],
    maxOverflowPx: 2,
  },
  report: {
    outDir: './reports',
    ledgerFile: 'qa-ledger.json',
    autoReport: true,
    projectName: 'My Full-Stack Web Platform',
    endpointsSummary: 'App http://localhost:3000 | API http://localhost:8080',
    unitTestSummary: 'Configure unitTestSummary in qa-toolbox.config.mjs',
    webhookProvider: 'feishu',
    webhookUrl: '',
  },
}
