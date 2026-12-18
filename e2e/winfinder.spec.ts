import { expect, test } from '@playwright/test';

test.describe('WinFinder E2E', () => {
  test('navigates folders, switches all 4 views, toggles hidden files, filters tags, and manages tabs', async ({ page }) => {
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

    // Click sidebar color tags (regression test: previously froze app via Zustand selector loop)
    await page.getByTestId('sidebar-tag-blue').click();
    await expect(page.getByTestId('entry-README.md')).toBeVisible();
    await expect(page.getByTestId('entry-architecture.json')).toHaveCount(0);
    await page.getByTestId('sidebar-tag-red').click();
    await expect(page.getByText(/No items tagged "red"/i)).toBeVisible();
    await page.getByTestId('sidebar-tag-red').click();
    await expect(page.getByTestId('entry-architecture.json')).toBeVisible();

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

  test('opens 1-click Quick Look for media files, creates/renames, handles conflict & undo', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('entry-liquid-glass.svg')).toBeVisible();

    // Single click on media file opens Quick Look immediately
    await page.getByTestId('entry-liquid-glass.svg').click();
    await expect(page.getByTestId('quicklook-modal')).toBeVisible();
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

  test('keeps dark-mode dropdown readable, hides test options, and displays About modal', async ({ page }) => {
    await page.goto('/');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-wf-theme', 'macos-liquid-finder');
    await expect(html).toHaveAttribute('data-wf-controls', 'left');

    // Settings hides dev-only stress/broken-plugin test buttons and enforces dark color-scheme
    await page.getByTestId('settings-btn').click();
    await expect(page.getByTestId('settings-modal')).toBeVisible();
    await page.getByRole('button', { name: 'dark', exact: true }).click();
    await expect(html).toHaveAttribute('data-wf-mode', 'dark');
    const scheme = await html.evaluate((el) => getComputedStyle(el).colorScheme);
    expect(scheme).toContain('dark');
    await expect(page.getByText('Load 50,000 Test Items')).toHaveCount(0);
    await expect(page.getByText('Simulate Broken Plugin')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // About modal
    await page.getByTestId('about-btn').click();
    await expect(page.getByTestId('about-modal')).toBeVisible();
    await expect(page.getByText('Fintech Point Software Solutions').first()).toBeVisible();
    await expect(page.getByRole('link', { name: /git\.ftpsofts\.com/ })).toBeVisible();
  });
});
