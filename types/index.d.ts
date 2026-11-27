export type QaLang = 'zh-CN' | 'en-US'
export type QaMode = 'fullstack' | 'zero-backend'
export type TargetFramework = 'auto' | 'vue3' | 'vite' | 'uniapp' | 'react' | 'nextjs' | 'custom'

export interface QaTargetConfig {
  id: string
  name: string
  framework: TargetFramework
  rootDir: string
  pagesDir?: string
  routesFile?: string
  apiDir?: string
  baseUrl?: string
  apiBaseUrl?: string
  pageGlob?: string
  apiGlob?: string
}

export interface NetworkSentinelConfig {
  enabled?: boolean
  successCodes?: Array<number | string>
  codeField?: string
  messageField?: string
  slowApiMs?: number
  ignoreUrlPatterns?: Array<string | RegExp>
  ignoreStatuses?: number[]
  failOnSlow?: boolean
}

export interface DomAuditConfig {
  dirtyTextRegex?: string
  dirtyImagePatterns?: string[]
  fallbackImagePatterns?: Array<string | RegExp>
  viewports?: number[]
  maxOverflowPx?: number
}

export interface ReportConfig {
  outDir?: string
  ledgerFile?: string
  autoReport?: boolean
  projectName?: string
  endpointsSummary?: string
  unitTestSummary?: string
  webhookUrl?: string
  webhookProvider?: 'feishu' | 'wecom' | 'slack' | 'generic'
}

export interface QaToolboxConfig {
  lang: QaLang
  mode: QaMode
  testDir: string
  targets: QaTargetConfig[]
  networkSentinel: NetworkSentinelConfig
  domAudit: DomAuditConfig
  report: ReportConfig
}

export interface QaCaseMetaInput {
  id?: string
  moduleId?: string
  moduleName?: string
  moduleScope?: string
  suite?: string
  suiteLabel?: string
  domain?: 'trade' | 'risk' | 'ops' | 'ui' | string
  steps?: string[]
  issueRefs?: string[]
  note?: string
}

export interface RawHttpResult<T = any> {
  status: number
  ok: boolean
  code: number
  errorCode?: string
  message: string
  data: T
  raw: any
}

export declare class ApiClientError extends Error {
  status: number
  code: number
  errorCode?: string
  raw: any
  constructor(message: string, details?: { status?: number; code?: number; errorCode?: string; raw?: any })
}

export declare function sendJsonRequest<T = any>(
  request: any,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH',
  url: string,
  options?: {
    headers?: Record<string, string>
    params?: Record<string, string | number | boolean | undefined>
    data?: unknown
  },
): Promise<RawHttpResult<T>>

export declare function assertBizSuccess<T = any>(res: RawHttpResult<T>, contextLabel: string, successCodes?: number[]): T
export declare function extractPageItems<T = any>(payload: any): { total: number; items: T[] }

export interface NetworkFailureRecord {
  url: string
  method: string
  status: number
  bizCode?: number | string
  bizMessage?: string
  reason: string
  durationMs: number
  timestamp: string
}

export interface SlowRequestRecord {
  url: string
  method: string
  status: number
  durationMs: number
  timestamp: string
}

export interface RecordedRequestRecord {
  url: string
  method: string
  status: number
  durationMs: number
  timestamp: string
  resourceType: string
  body?: any
}

export type RequiredRequestSpec =
  | string
  | RegExp
  | {
      url: string | RegExp
      method?: string
      label?: string
    }

export interface NetworkSentinelHandle {
  pause(): void
  resume(): void
  clear(): void
  waitSettled(): Promise<void>
  getRecordedRequests(): RecordedRequestRecord[]
  findRequests(pattern: string | RegExp, options?: { method?: string }): RecordedRequestRecord[]
  assertRequestsFired(requiredPatterns?: RequiredRequestSpec[], contextLabel?: string): void
  assertRequestsFiredAsync(requiredPatterns?: RequiredRequestSpec[], contextLabel?: string, options?: { timeoutMs?: number }): Promise<void>
  getFailures(): NetworkFailureRecord[]
  getSlowRequests(): SlowRequestRecord[]
  getSummary(): {
    requestCount: number
    failureCount: number
    slowCount: number
    failures: NetworkFailureRecord[]
    slowRequests: SlowRequestRecord[]
  }
  assertNoSilentFailuresAsync(contextLabel?: string): Promise<void>
  assertNoSilentFailures(contextLabel?: string): void
  detach(): void
}

export declare function attachNetworkSentinel(page: any, options?: NetworkSentinelConfig): NetworkSentinelHandle
export declare function expectInitialRequests(
  sentinel: NetworkSentinelHandle,
  requiredPatterns: RequiredRequestSpec[],
  contextLabel?: string,
  options?: { timeoutMs?: number },
): Promise<void>

export declare function visibleClickableByExactText(page: any, text: string): any
export declare function visibleTextLocator(page: any, text: string | RegExp): any
export declare function assertNoUncaughtPageErrors(errors: string[], contextLabel: string): void
export declare function assertNoHorizontalOverflow(page: any, contextLabel: string, options?: { viewports?: number[]; maxOverflowPx?: number }): Promise<void>
export declare function collectRenderedMediaUrls(
  page: any,
  options?: { rootSelector?: string },
): Promise<{
  items: Array<{ src: string; complete: boolean; naturalWidth: number; visible: boolean; source: 'img' | 'background-image' }>
  brokenImgs: Array<{ src: string; complete: boolean; naturalWidth: number; visible: boolean; source: 'img' }>
  urls: string[]
}>
export declare function assertDomDisplayQuality(
  page: any,
  contextLabel: string,
  options?: {
    rootSelector?: string
    dirtyRegex?: RegExp
    allowEmptyText?: boolean
    fallbackImagePatterns?: Array<string | RegExp>
    allowFallbackImages?: boolean
    checkOverflow?: boolean
    viewports?: number[]
  },
): Promise<void>
export declare function assertMediaBindings(
  page: any,
  contextLabel: string,
  options?: {
    rootSelector?: string
    expectedUrls?: string[]
    fallbackPatterns?: Array<string | RegExp>
    minMatchedCount?: number
    timeoutMs?: number
  },
): Promise<{ renderedUrls: string[]; matchedUrls: string[] }>

export declare function probeDynamicBinding(
  page: any,
  contextLabel: string,
  options: {
    urlPattern: string | RegExp
    method?: string
    mutateBody: (body: any) => any | Promise<any>
    navigate: () => Promise<void>
    expectText: string | RegExp | Array<string | RegExp>
    forbidText?: string | RegExp | Array<string | RegExp>
    rootSelector?: string
    timeoutMs?: number
  },
): Promise<{ interceptCount: number; text: string }>

export declare function assertHydrationConsistency(
  page: any,
  contextLabel: string,
  options: {
    sentinel?: NetworkSentinelHandle
    requiredInitialRequests?: RequiredRequestSpec[]
    readMetric: () => Promise<string | number> | string | number
    expectedValue?: string | number
    triggerAction?: () => Promise<void>
    settleMs?: number
    timeoutMs?: number
  },
): Promise<{ initialValue: string | number; afterValue: string | number }>

export declare function assertAuthRedirectCleanBackStack(
  page: any,
  contextLabel: string,
  options: {
    entryUrl?: string
    protectedUrl?: string
    navigateToProtected?: (page: any) => Promise<void>
    loginUrlPattern: string | RegExp
    performLogin: (page: any) => Promise<void>
    targetUrlPattern: string | RegExp
    triggerBack?: (page: any) => Promise<void>
    expectedBackUrlPattern?: string | RegExp
    timeoutMs?: number
    settleMs?: number
  },
): Promise<{ loginUrl: string; targetUrl: string; afterBackUrl: string }>

export declare function qaMeta(testInfo: any, meta: QaCaseMetaInput): void
export declare function extractQaMeta(annotations?: Array<{ type: string; description?: string }>): QaCaseMetaInput | null

export declare function loadConfig(cwd?: string, explicitPath?: string): Promise<QaToolboxConfig>
export declare function auditCoverage(config: QaToolboxConfig, cwd?: string): Promise<{
  summary: { targets: number; pagesTotal: number; pagesCovered: number; apisTotal: number; apisCovered: number }
  targets: Array<{
    id: string
    name: string
    framework: string
    pagesTotal: number
    pagesCovered: number
    untestedPages: string[]
    apisTotal: number
    apisCovered: number
    untestedApis: Array<{ method: string; url: string; fn: string; file: string }>
  }>
}>
export declare function buildAllReports(options: {
  ledgerPath?: string
  outDir?: string
  lang?: QaLang
  config?: QaToolboxConfig
  cwd?: string
}): Promise<{
  ledgerPath: string
  ledgerHtmlPath: string
  executiveHtmlPath: string
  bugTicketsPath: string
}>
export declare function sendWebhookNotification(options: {
  webhookUrl: string
  provider?: 'feishu' | 'wecom' | 'slack' | 'generic'
  ledger: any
  lang?: QaLang
}): Promise<{ ok: boolean; status: number; body: string }>
export default class QaToolboxReporter {
  constructor(options?: Partial<QaToolboxConfig> & { configPath?: string; cwd?: string })
  onBegin(config: any, suite: any): void
  onTestEnd(test: any, result: any): void
  onEnd(result: any): Promise<void>
}
