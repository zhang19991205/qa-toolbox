import { test as base, expect, type Page } from '@playwright/test'
import { attachNetworkSentinel, assertNoUncaughtPageErrors, type NetworkSentinelHandle } from 'qa-toolbox/runtime'
import qaConfig from '../qa-toolbox.config.mjs'

export interface QaFixtures {
  appPage: Page
  appPageErrors: string[]
  sentinel: NetworkSentinelHandle
}

export const test = base.extend<QaFixtures>({
  appPage: async ({ browser }, use) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    await use(page)
    await context.close()
  },

  appPageErrors: async ({ appPage }, use) => {
    const errors: string[] = []
    appPage.on('pageerror', (err) => errors.push(String(err)))
    appPage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    await use(errors)
    assertNoUncaughtPageErrors(errors, 'appPage runtime check')
  },

  sentinel: async ({ appPage }, use) => {
    const handle = attachNetworkSentinel(appPage, qaConfig.networkSentinel)
    await use(handle)
    await handle.waitSettled()
    handle.assertNoSilentFailures('Global Network Sentinel')
    handle.detach()
  },
})

export { expect }
