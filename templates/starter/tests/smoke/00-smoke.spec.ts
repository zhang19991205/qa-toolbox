import { assertDomDisplayQuality, qaMeta } from 'qa-toolbox/runtime'
import { test } from '../fixtures'

test.describe('MOD-01 Environment & Home Smoke', () => {
  test('1. Base URL loads with zero console errors, silent API errors, or dirty DOM values', async ({
    appPage,
    appPageErrors,
    sentinel,
  }, testInfo) => {
    qaMeta(testInfo, {
      id: 'SMK-01',
      moduleId: 'MOD-01',
      moduleName: 'Environment & Connectivity Smoke',
      suite: 'smoke',
      suiteLabel: 'Smoke',
      domain: 'ui',
      steps: [
        'Navigate to target baseUrl',
        'Verify network sentinel detects zero HTTP >= 400 or business code != 200/0',
        'Run DOM display quality scan (dirty tokens, broken images, responsive overflow)',
      ],
    })

    const baseUrl = process.env.E2E_APP_BASE_URL || 'http://localhost:3000'
    await appPage.goto(baseUrl, { waitUntil: 'domcontentloaded' })
    await assertDomDisplayQuality(appPage, 'Home page DOM audit', { checkOverflow: true, viewports: [1440, 480] })
    await sentinel.assertNoSilentFailuresAsync('Home smoke sentinel')
    if (appPageErrors.length > 0) {
      throw new Error(appPageErrors.join('\n'))
    }
  })
})
