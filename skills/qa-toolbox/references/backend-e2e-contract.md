# Backend E2E Test Environment Contract Template / 后端测试辅助配合规范模板

> **Core Security Principle / 四道安全门禁红线**：  
> Any E2E helper endpoint MUST only operate when ALL FOUR guards are satisfied:
> 1. **Profile Isolation**: Enabled strictly in `dev` / `test` profiles (`@Profile({"dev", "test"})`), never compiled/activated in `prod`.
> 2. **Feature Toggle**: Explicit config flag `e2e.helper.enabled=true` (defaults to `false`).
> 3. **Secret Header**: Validated constant `X-E2E-Secret` request header on every helper request.
> 4. **Whitelist Restriction**: Helper operations (fixed captcha/SMS, limit reset, mock payment) reject any account outside configured test whitelist accounts (`E2E_TEST_PHONES`).

---

## Standard Helper Checklist (Enable Only What Your Project Uses)

| ID | Need | Suggested Dev/Test Endpoint or Config | Purpose |
| :--- | :--- | :--- | :--- |
| **B1** | Admin Login | `captchaEnabled=false` in dev/test config | Allows headless login without manual OCR cracking |
| **B2** | Client SMS Bypass | Fixed captcha/SMS code + `POST /e2e/auth/reset-sms-limit` (whitelist only) | Keeps real prod captcha/429 intact while unblocking whitelist tests |
| **B3** | Mock Payment Callback | `POST /e2e/pay/mock-success` | Triggers real order-paid state transition without real money |
| **B4** | External Gateway Mocks | Dev/Test mock channels for Logistics / Refund / SMS | Avoids hitting real third-party billing during automated runs |
