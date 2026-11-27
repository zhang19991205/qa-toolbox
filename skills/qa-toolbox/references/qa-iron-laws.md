# QA Iron Laws / 测试执行铁律

## 1. Read Frontend Call-Sites Before Writing API Tests
- Never guess API payloads from backend docs alone.
- Always open the actual frontend view/modal/form component and inspect what payload fields it constructs (for instance, omitting optional fields just like the UI does).
- High-value real defects are often caught precisely because the UI sends field A while the backend accidentally requires field B.

## 2. Three Rules of Zero Data Pollution
- **Rule A (Deletable Entities)**: Create unique timestamped records -> verify -> delete inside `finally { ... }`.
- **Rule B (Non-Deletable Entities)**: Reuse a fixed deterministic code/key (e.g., `E2E_TEST_PKG`, `STORE_E2E_01`) -> verify update/enable -> disable in `finally { ... }` so repeated runs never bloat tables.
- **Rule C (Shared Configs & Prices)**: Snapshot original configuration/version -> apply temporary delta -> assert -> restore original values inside `finally { ... }`.

## 3. Silent-Failure Network Sentinel & Visible DOM Selectors
- Attach `attachNetworkSentinel(page)` in shared fixtures so silent `HTTP 200 { code: 500 }` toast errors fail the test immediately.
- In keep-alive SPAs (Vue keep-alive / UniApp tabs), always scope text/click locators to `:visible` elements using `visibleClickableByExactText` / `visibleTextLocator`.

## 4. Never Soften Assertions to Mask Real Bugs
- Distinguish script alignment fixes (wrong assertion field name, missing test wait, test fixture selection) from real bugs (SQL errors, 500s, null-pointer crashes, contract mismatches).
- Leave failing tests red until the underlying code fix is verified end-to-end.

## 5. Four Mandatory Semantic Fidelity Gates (Anti-False-Green)
- **Media URL & Fallback Guard (`assertMediaBindings` / `fallbackImagePatterns`)**: Never treat `img.naturalWidth > 0` alone as proof that an image rendered properly. Fallback placeholder images also load cleanly when field names mismatch, and UniApp/mobile wrappers often render via CSS `background-image`. Always verify rendered `<img>` + `background-image` URLs against expected API asset URLs and ban fallback URL patterns when real assets exist.
- **Anti-Hardcode Dynamic Binding Probe (`probeDynamicBinding`)**: Static read-only assertions cannot distinguish real API-driven text from hardcoded copy (e.g., fixed `"1:1"` ratio text). For rates, rules, quotas, and prices, intercept and mutate the API payload (e.g. `2.0 -> 7.0`) and assert the UI updates to match and no longer displays the stale value.
- **First-Screen Request & Hydration Consistency (`expectInitialRequests` + `assertHydrationConsistency`)**: A page must actually fetch its primary/badge data on mount rather than showing `"0"` until a secondary tab is clicked. Assert required mount requests fired AND verify initial counts/badges match backend totals and remain consistent across tab switches.
- **Guest Auth-Guard & Clean Back-Stack (`assertAuthRedirectCleanBackStack`)**: Never test protected pages using only pre-injected tokens. Run at least one clean guest context flow per protected entry: visit protected page -> verify login interception -> log in -> land on target -> trigger back navigation -> assert the user does NOT bounce back to the login screen (`redirectTo` / `replace`, never `navigateTo` / `push`).
