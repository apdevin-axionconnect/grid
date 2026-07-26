const { test, expect } = require('@playwright/test');

test.describe('GridWars E2E Tests', () => {
  test('Page loads and generates randomized anonymous user credentials', async ({ page }) => {
    await page.goto('/');

    // Verify page title / main heading
    const headerTitle = page.locator('h1', { hasText: 'GRIDWARS' });
    await expect(headerTitle).toBeVisible();

    // Verify "Your claim" section displays a generated username
    const playerStatsContainer = page.locator('div').filter({ hasText: /^Your claim$/ }).locator('xpath=..');
    const usernameLocator = playerStatsContainer.locator('.truncate.font-display');
    await expect(usernameLocator).toBeVisible();
    const username = await usernameLocator.textContent();
    expect(username).toBeTruthy();
    expect(username).not.toBe('—');

    // Verify block count is 0 initially
    await expect(playerStatsContainer).toContainText('0 blocks held');
  });

  test('Claiming/capturing a cell updates cell color, user stats, activity feed, and standings', async ({ page }) => {
    await page.goto('/');

    // Wait for the grid to render
    const cell = page.locator('[data-cell-id="5-5"]');
    await expect(cell).toBeVisible();

    // Get initial state of the cell (should have unclaimed color rgb(36, 40, 48))
    const initialBgColor = await cell.evaluate((el) => window.getComputedStyle(el).backgroundColor);
    expect(initialBgColor).toBe('rgb(36, 40, 48)');

    // Capture the cell
    await cell.click();

    // Check that background color has changed (should not be rgb(36, 40, 48) anymore)
    await expect(async () => {
      const newBgColor = await cell.evaluate((el) => window.getComputedStyle(el).backgroundColor);
      expect(newBgColor).not.toBe('rgb(36, 40, 48)');
    }).toPass();

    // Verify user stats increments to 1 block held
    const playerStatsContainer = page.locator('div').filter({ hasText: /^Your claim$/ }).locator('xpath=..');
    await expect(playerStatsContainer).toContainText('1 block held');

    // Verify dispatch log (activity feed) has been updated with capture action
    const usernameLocator = playerStatsContainer.locator('.truncate.font-display');
    const username = await usernameLocator.textContent();
    const expectedLogMsg = `${username} captured cell 5-5`;

    const activityFeed = page.locator('div').filter({ hasText: /^Dispatch log$/ }).locator('xpath=..');
    await expect(activityFeed).toContainText(expectedLogMsg);

    // Verify standings (leaderboard) has been updated
    const standings = page.locator('div').filter({ hasText: /^Standings$/ }).locator('xpath=..');
    await expect(standings).toContainText(username);
    await expect(standings).toContainText('1');
  });

  test('Zoom utility adjustments', async ({ page }) => {
    await page.goto('/');

    // Locate zoom buttons and indicator
    const zoomInBtn = page.locator('[aria-label="Zoom in"]');
    const zoomOutBtn = page.locator('[aria-label="Zoom out"]');
    const zoomIndicator = page.locator('span:has-text("%")');

    await expect(zoomIndicator).toHaveText('100%');

    // Zoom in
    await zoomInBtn.click();
    await expect(zoomIndicator).toHaveText('125%');

    // Zoom out twice
    await zoomOutBtn.click();
    await expect(zoomIndicator).toHaveText('100%');

    await zoomOutBtn.click();
    await expect(zoomIndicator).toHaveText('75%');
  });

  test('Multiplayer synchronization and conflict resolution', async ({ browser }) => {
    // Open two distinct browser contexts to simulate two different players
    const contextA = await browser.newContext();
    const pageA = await contextA.newPage();
    await pageA.goto('/');

    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    await pageB.goto('/');

    // Wait for the UI on both pages
    const cellA = pageA.locator('[data-cell-id="10-10"]');
    const cellB = pageB.locator('[data-cell-id="10-10"]');
    await expect(cellA).toBeVisible();
    await expect(cellB).toBeVisible();

    // Get Player A details
    const playerStatsContainerA = pageA.locator('div').filter({ hasText: /^Your claim$/ }).locator('xpath=..');
    const usernameALocator = playerStatsContainerA.locator('.truncate.font-display');
    await expect(usernameALocator).toBeVisible();
    const usernameA = await usernameALocator.textContent();

    const colorBoxA = playerStatsContainerA.locator('.h-10');
    const styleA = await colorBoxA.getAttribute('style');
    const colorMatch = styleA.match(/background-color:\s*([^;]+)/);
    const colorA = colorMatch ? colorMatch[1].trim() : null;
    expect(colorA).toBeTruthy();

    // Player A captures cell 10-10
    await cellA.click();

    // Verify cell 10-10 on Player A's screen shows the captured state
    await expect(async () => {
      const bgA = await cellA.evaluate((el) => window.getComputedStyle(el).backgroundColor);
      expect(bgA).not.toBe('rgb(36, 40, 48)');
    }).toPass();

    // Verify cell 10-10 on Player B's screen is updated in real-time
    await expect(async () => {
      const bgB = await cellB.evaluate((el) => window.getComputedStyle(el).backgroundColor);
      expect(bgB).not.toBe('rgb(36, 40, 48)');
    }).toPass();

    // Verify that Player B sees Player A's username in Standings and Dispatch log
    const standingsB = pageB.locator('div').filter({ hasText: /^Standings$/ }).locator('xpath=..');
    await expect(standingsB).toContainText(usernameA);

    const activityFeedB = pageB.locator('div').filter({ hasText: /^Dispatch log$/ }).locator('xpath=..');
    await expect(activityFeedB).toContainText(`${usernameA} captured cell 10-10`);

    // Conflict Resolution: Player B tries to capture cell 10-10 which is already owned by Player A
    // Since the client already knows it is captured, clicking on it shouldn't trigger another capture.
    await cellB.click();

    // The cell's background should still belong to Player A (not change)
    const finalBgB = await cellB.evaluate((el) => window.getComputedStyle(el).backgroundColor);
    const finalBgA = await cellA.evaluate((el) => window.getComputedStyle(el).backgroundColor);
    expect(finalBgB).toBe(finalBgA);

    await contextA.close();
    await contextB.close();
  });

  test('Grid Reset action clears all claimed cells', async ({ page }) => {
    await page.goto('/');

    const cell = page.locator('[data-cell-id="15-15"]');
    await expect(cell).toBeVisible();

    // Claim a cell
    await cell.click();

    // Verify that the cell is captured
    await expect(async () => {
      const bg = await cell.evaluate((el) => window.getComputedStyle(el).backgroundColor);
      expect(bg).not.toBe('rgb(36, 40, 48)');
    }).toPass();

    // Click Reset
    const resetBtn = page.locator('button:has-text("Reset")');
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();

    // Verify cell is cleared back to unclaimed color
    await expect(async () => {
      const bgAfterReset = await cell.evaluate((el) => window.getComputedStyle(el).backgroundColor);
      expect(bgAfterReset).toBe('rgb(36, 40, 48)');
    }).toPass();

    // Verify user claim block count resets to 0
    const playerStatsContainer = page.locator('div').filter({ hasText: /^Your claim$/ }).locator('xpath=..');
    await expect(playerStatsContainer).toContainText('0 blocks held');

    // Verify dispatch log reports the reset
    const activityFeed = page.locator('div').filter({ hasText: /^Dispatch log$/ }).locator('xpath=..');
    await expect(activityFeed).toContainText('Playground was reset');
  });
});
