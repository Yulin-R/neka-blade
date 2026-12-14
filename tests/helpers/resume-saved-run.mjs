export async function resumeSavedRun(page) {
  await page.waitForFunction(() => window.__nekaFormal?.ready
    && (window.__nekaFormal.snapshot().scene === 'Expedition'
      || window.__nekaFormal.snapshot().activeCampService === 'saved-run'));
  const scene = await page.evaluate(() => window.__nekaFormal.snapshot().scene);
  if (scene === 'Camp') await page.getByRole('button', { name: '继续本趟' }).click();
  await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
}
