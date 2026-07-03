const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.clear();
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
});

test('초기 로드 시 국어 탭이 활성화되고 평어 카드가 표시된다', async ({ page }) => {
  await expect(page.getByTestId('tab-korean')).toHaveClass(/active/);
  const cards = page.locator('[data-testid^="phrase-card-"]');
  await expect(cards.first()).toBeVisible();
  const count = await cards.count();
  expect(count).toBeGreaterThan(0);
});

test('과목 탭을 전환하면 해당 과목 카드만 표시된다', async ({ page }) => {
  await page.getByTestId('tab-math').click();
  await expect(page.getByTestId('tab-math')).toHaveClass(/active/);

  const state = await page.evaluate(() => window.__getState());
  expect(state.activeTab).toBe('math');

  const chips = page.locator('.subject-chip');
  const chipCount = await chips.count();
  expect(chipCount).toBeGreaterThan(0);
  for (let i = 0; i < chipCount; i++) {
    await expect(chips.nth(i)).toHaveText('수학');
  }
});

test('검색어를 입력하면 문구가 필터링되고, 없는 검색어는 빈 결과를 표시한다', async ({ page }) => {
  // 국어 탭이 기본 활성 상태이므로 수학 탭으로 전환 후 검색해야 매칭됨
  await page.getByTestId('tab-math').click();
  await page.getByTestId('search-input').fill('사칙연산');
  await expect(page.locator('[data-testid^="phrase-card-"]').first()).toContainText('사칙연산');

  await page.getByTestId('search-input').fill('존재하지않는검색어zzz');
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.locator('[data-testid^="phrase-card-"]')).toHaveCount(0);
});

test('성취수준 필터 칩을 클릭하면 해당 수준의 문구만 표시된다', async ({ page }) => {
  await page.getByTestId('level-chip-노력요함').click();
  await expect(page.getByTestId('level-chip-노력요함')).toHaveClass(/active/);

  const metas = page.locator('.card-meta');
  const count = await metas.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await expect(metas.nth(i)).toContainText('노력요함');
  }
});

test('즐겨찾기를 토글하면 즐겨찾기 탭에 반영되고 새 페이지에서도 유지된다', async ({ page, context }) => {
  const firstCard = page.locator('[data-testid^="phrase-card-"]').first();
  const cardId = await firstCard.getAttribute('data-testid');
  const phraseId = cardId.replace('phrase-card-', '');

  await page.getByTestId(`fav-btn-${phraseId}`).click();
  await expect(page.getByTestId(`fav-btn-${phraseId}`)).toHaveClass(/fav-active/);

  await page.getByTestId('tab-favorites').click();
  await expect(page.getByTestId(`phrase-card-${phraseId}`)).toBeVisible();

  const newPage = await context.newPage();
  await newPage.goto('/');
  await newPage.waitForLoadState('networkidle');
  const state = await newPage.evaluate(() => window.__getState());
  expect(state.favorites).toContain(phraseId);
  await newPage.close();
});

test('나만의 평어를 추가, 수정, 삭제할 수 있다', async ({ page }) => {
  await page.getByTestId('tab-custom').click();

  await page.getByTestId('cf-subject').selectOption('science');
  await page.getByTestId('cf-level').selectOption('잘함');
  await page.getByTestId('cf-unit').fill('4단원');
  await page.getByTestId('cf-text').fill('테스트용 커스텀 평어 문구입니다.');
  await page.getByTestId('cf-submit').click();

  await expect(page.locator('[data-testid^="phrase-card-custom-"]')).toContainText('테스트용 커스텀 평어 문구입니다.');

  const stateAfterAdd = await page.evaluate(() => window.__getState());
  expect(stateAfterAdd.customPhrases.length).toBe(1);
  const customId = stateAfterAdd.customPhrases[0].id;

  await page.getByTestId(`edit-btn-${customId}`).click();
  await page.getByTestId('cf-text').fill('수정된 커스텀 평어 문구입니다.');
  await page.getByTestId('cf-submit').click();
  await expect(page.getByTestId(`phrase-card-${customId}`)).toContainText('수정된 커스텀 평어 문구입니다.');

  await page.getByTestId(`delete-btn-${customId}`).click();
  await page.getByTestId(`delete-btn-${customId}`).click();
  await expect(page.getByTestId(`phrase-card-${customId}`)).toHaveCount(0);

  const stateAfterDelete = await page.evaluate(() => window.__getState());
  expect(stateAfterDelete.customPhrases.length).toBe(0);
});

test('복사 버튼을 클릭하면 성공 토스트가 표시된다', async ({ page }) => {
  const firstCard = page.locator('[data-testid^="phrase-card-"]').first();
  const cardId = await firstCard.getAttribute('data-testid');
  const phraseId = cardId.replace('phrase-card-', '');

  await page.getByTestId(`copy-btn-${phraseId}`).click();
  const toast = page.getByTestId('toast');
  await expect(toast).toBeVisible();
  await expect(toast).toContainText('복사되었습니다');
});

test('내보내기 데이터에 즐겨찾기와 나만의 문구가 포함된다', async ({ page }) => {
  await page.evaluate(() => {
    window.__addCustomPhrase({ subjectId: 'english', level: '보통', unit: '1단원', text: '내보내기 검증용 문구' });
  });
  const firstCard = page.locator('[data-testid^="phrase-card-"]').first();
  const cardId = await firstCard.getAttribute('data-testid');
  const phraseId = cardId.replace('phrase-card-', '');
  await page.evaluate((id) => window.__toggleFavorite(id), phraseId);

  const exported = await page.evaluate(() => window.__exportData());
  const data = JSON.parse(exported);
  expect(data.favorites).toContain(phraseId);
  expect(data.customPhrases.some((p) => p.text === '내보내기 검증용 문구')).toBe(true);
});
