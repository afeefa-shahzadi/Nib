# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: studio-flows.spec.ts >> Studio Flows >> unauthenticated users are redirected from /studio to /login
- Location: tests\e2e\studio-flows.spec.ts:4:3

# Error details

```
Error: expect(page).toHaveURL(expected) failed

Expected pattern: /.*\/auth\/login/
Received string:  "http://localhost:3000/login?redirect=%2Fstudio"
Timeout: 5000ms

Call log:
  - Expect "toHaveURL" with timeout 5000ms
    13 × unexpected value "http://localhost:3000/login?redirect=%2Fstudio"

```

```yaml
- banner:
  - link "Mycelium":
    - /url: /
  - navigation:
    - link "Feed":
      - /url: /feed
    - link "Product":
      - /url: /product
    - link "Earn":
      - /url: /earn
    - link "Leaderboard":
      - /url: /leaderboard
    - link "Pricing":
      - /url: /pricing
    - link "Docs":
      - /url: /docs
    - link "About":
      - /url: /about
  - link "Sign in":
    - /url: /login
  - link "Get started":
    - /url: /signup
- main:
  - heading "Welcome back" [level=1]
  - paragraph: Where would you like to land?
  - button "I'm a reader Follow authors, tip pieces, jump into debates.":
    - paragraph: I'm a reader
    - paragraph: Follow authors, tip pieces, jump into debates.
  - button "I'm an author Publish adaptive pieces, run tiers, host debates.":
    - paragraph: I'm an author
    - paragraph: Publish adaptive pieces, run tiers, host debates.
- contentinfo:
  - link "Mycelium":
    - /url: /
  - paragraph: Adaptive publishing for serious creators. Slow reading, real earnings, no ads — ever.
  - link "Twitter / X":
    - /url: https://twitter.com/mycelium
    - img
  - link "GitHub":
    - /url: https://github.com/mycelium
    - img
  - link "LinkedIn":
    - /url: https://linkedin.com/company/mycelium
    - img
  - link "Instagram":
    - /url: https://instagram.com/mycelium
    - img
  - link "YouTube":
    - /url: https://youtube.com/@mycelium
    - img
  - heading "Product" [level=4]
  - list:
    - listitem:
      - link "Overview":
        - /url: /product
    - listitem:
      - link "Feed":
        - /url: /feed
    - listitem:
      - link "Collections":
        - /url: /collections
    - listitem:
      - link "Search":
        - /url: /search
    - listitem:
      - link "Pricing":
        - /url: /pricing
  - heading "Earn" [level=4]
  - list:
    - listitem:
      - link "Earning guide":
        - /url: /earn
    - listitem:
      - link "Leaderboard":
        - /url: /leaderboard
    - listitem:
      - link "Docs":
        - /url: /docs
  - heading "Company" [level=4]
  - list:
    - listitem:
      - link "About":
        - /url: /about
    - listitem:
      - link "Contact":
        - /url: /contact
    - listitem:
      - link "Discover":
        - /url: /feed
  - heading "Legal" [level=4]
  - list:
    - listitem:
      - link "Privacy":
        - /url: /privacy
    - listitem:
      - link "Terms":
        - /url: /terms
    - listitem:
      - link "Sitemap":
        - /url: /sitemap.xml
    - listitem:
      - link "RSS":
        - /url: /feed.xml
  - paragraph: © 2026 Mycelium. Built for thoughtful writing.
  - paragraph: Crafted with care · No ads, ever.
- heading "We value your privacy" [level=3]
- button "Close"
- paragraph: We use strictly necessary cookies to make our site work. We'd also like to set optional cookies to help us improve it. We won't set optional cookies unless you enable them.
- button "Accept all"
- button "Essential only"
- button "Customize"
- region "Notifications alt+T"
- alert
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test.describe('Studio Flows', () => {
  4  |   test('unauthenticated users are redirected from /studio to /login', async ({ page }) => {
  5  |     await page.goto('/studio');
> 6  |     await expect(page).toHaveURL(/.*\/auth\/login/);
     |                        ^ Error: expect(page).toHaveURL(expected) failed
  7  |   });
  8  | 
  9  |   // These tests assume the user is authenticated, which would require
  10 |   // setting up the authentication state in Playwright, usually via globalSetup
  11 |   // or beforeAll using the seeded database data.
  12 |   // We mock out the structure for now based on the Phase 16 E2E CI/CD requirement.
  13 | 
  14 |   test.describe('Authenticated Studio Access', () => {
  15 |     test.beforeEach(async ({ page }) => {
  16 |       // Setup authenticated state (pseudo-code)
  17 |       // await setupAuthSession(page, "e2e_test_user");
  18 |     });
  19 | 
  20 |     test('can view dashboard and recent activity', async ({ page }) => {
  21 |       // await page.goto('/studio');
  22 |       // await expect(page.getByText('E2E Test Workspace')).toBeVisible();
  23 |       // await expect(page.getByText('E2E Test Draft')).toBeVisible();
  24 |     });
  25 | 
  26 |     test('can open composer and use retrieval assistant', async ({ page }) => {
  27 |       // await page.goto('/studio/drafts/e2e-test-draft');
  28 |       // await expect(page.locator('.ProseMirror')).toBeVisible();
  29 |       // await page.getByRole('button', { name: 'Archive' }).click();
  30 |       // await expect(page.getByPlaceholder('Search prior blocks…')).toBeVisible();
  31 |     });
  32 |   });
  33 | });
  34 | 
```