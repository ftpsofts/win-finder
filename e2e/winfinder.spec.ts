import { expect, test } from '@playwright/test';

test.describe('WinFinder E2E', () => {
  test('navigates folders, switches all 4 views, toggles hidden files, and manages tabs', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('winfinder-shell')).toBeVisible();
    await expect(page.getByTestId('entry-README.md')).toBeVisible();

    // Hidden files toggle
    await expect(page.getByTestId('entry-.hidden-config')).toHaveCount(0);
    await page.getByTestId('toggle-hidden-btn').click();
    await expect(page.getByTestId('entry-.hidden-config')).toBeVisible();

    // Switch through all 4 views
    await page.getByTestId('view-icon').click();
    await expect(page.getByTestId('icon-view')).toBeVisible();
    await page.getByTestId('view-column').click();
    await expect(page.getByTestId('column-view')).toBeVisible();
    await page.getByTestId('view-gallery').click();
    await expect(page.getByTestId('gallery-view')).toBeVisible();
    await page.getByTestId('view-list').click();
    await expect(page.getByTestId('list-view')).toBeVisible();

    // Open Documents subfolder
    await page.getByTestId('entry-Documents').dblclick();
    await expect(page.getByTestId('entry-Roadmap.md')).toBeVisible();

    // Tab management
    await page.getByTestId('new-tab-btn').click();
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(2);
    await page.keyboard.press('Control+w');
    await expect(tabs).toHaveCount(1);
  });

  test('creates, renames, copies/conflicts, undoes, and uses Quick Look + custom plugin preview', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('entry-sample.wfnote')).toBeVisible();

    // Quick Look on custom plugin .wfnote file
    await page.getByTestId('entry-sample.wfnote').click();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('quicklook-modal')).toBeVisible();
    await expect(page.getByText('Plugin Preview')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('quicklook-modal')).toHaveCount(0);

    // Create new folder & rename inline
    await page.getByTestId('new-folder-btn').click();
    const renameInput = page.getByLabel('Rename item');
    await expect(renameInput).toBeVisible();
    await renameInput.fill('E2EFolder');
    await renameInput.press('Enter');
    await expect(page.getByTestId('entry-E2EFolder')).toBeVisible();

    // Copy + Paste inside same folder triggers conflict modal -> Keep Both
    await page.getByTestId('entry-README.md').click();
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+v');
    await expect(page.getByTestId('conflict-modal')).toBeVisible();
    await page.getByRole('button', { name: 'Keep Both' }).click();
    await expect(page.getByTestId('entry-README (1).md')).toBeVisible();

    // Undo removes the copied file
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('entry-README (1).md')).toHaveCount(0);
  });

  test('live-swaps themes (left ↔ right controls), isolates broken plugin, and opens About modal', async ({ page }) => {
    await page.goto('/');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-wf-theme', 'macos-liquid-finder');
    await expect(html).toHaveAttribute('data-wf-controls', 'left');

    // Open Settings and hot-swap to minimal-test-theme
    await page.getByTestId('settings-btn').click();
    await expect(page.getByTestId('settings-modal')).toBeVisible();
    await page.getByTestId('theme-option-minimal-test-theme').click();
    await expect(html).toHaveAttribute('data-wf-theme', 'minimal-test-theme');
    await expect(html).toHaveAttribute('data-wf-controls', 'right');

    // Broken plugin resilience inside Quick Look Error Boundary
    await page.getByTestId('toggle-broken-plugin-demo').click();
    await page.keyboard.press('Escape');
    await page.getByTestId('entry-README.md').click();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('plugin-error-broken-demo-plugin')).toBeVisible();
    await page.getByRole('button', { name: 'Disable Plugin' }).click();
    await page.keyboard.press('Escape');

    // About modal
    await page.getByTestId('about-btn').click();
    await expect(page.getByTestId('about-modal')).toBeVisible();
    await expect(page.getByText('Fintech Point Software Solutions').first()).toBeVisible();
    await expect(page.getByRole('link', { name: /git\.ftpsofts\.com/ })).toBeVisible();
  });
});
