import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ExcelJS from 'exceljs';
import { exportFinanceWorkbook, parseFinanceWorkbook } from '../src/lib/financeResultExcel.ts';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = new URL('../.test-output/', import.meta.url);
await fs.mkdir(out, { recursive: true });
const fixture = {
  authAccounts: {
    admin: { username: 'admin', password: 'test-only', role: 'admin' },
    staff: { username: 'staff', password: 'test-only', role: 'user' },
  },
  shows: { legacy: { id: 'legacy', name: 'Original 2026 Show', dealership: 'Geelong', startDate: '2026-12-10', finishDate: '2026-12-12', target2026: 5, status: 'Not Started', siteLocation: { state: 'VIC', suburb: 'Geelong' }, teamMembers: [] } },
  showBudgets: { legacy: { totalDealerCost: 600, totalFactoryCosts: 400 } },
  years: { 2027: {} },
};
const mock = `
import { activeYear, yearPath as resolvePath } from '/src/lib/showYear.ts';
import { mergeShowFields } from '/src/lib/showPlanning.ts';
// Track account reads and writes across reloads, including year changes.
const yearPath = (path) => {
  const resolved = resolvePath(path);
  if (['authAccounts', 'userAccounts'].includes(resolved.split('/')[0])) {
    sessionStorage.setItem('test-account-access', resolved);
  }
  return resolved;
};
const read = () => JSON.parse(localStorage.getItem('test-db'));
const lookup = (root, path) => path.split('/').reduce((value, key) => value?.[key], root) ?? null;
const put = (root, path, value) => { const parts = path.split('/'); let node = root; for (const part of parts.slice(0, -1)) node = node[part] ??= {}; if (value === null) delete node[parts.at(-1)]; else node[parts.at(-1)] = value; };
export const dbGet = async (path) => lookup(read(), yearPath(path));
export const dbGet2026ShowsForFinanceTemplate = async () => read().shows;
export const dbSet = async (path, value) => { const root = read(); put(root, yearPath(path), value); localStorage.setItem('test-db', JSON.stringify(root)); };
export const dbUpdate = async (path, values) => { const root = read(); for (const [key, value] of Object.entries(values)) put(root, yearPath(path) + '/' + key, value); localStorage.setItem('test-db', JSON.stringify(root)); };
export const dbRemove = async (path) => dbSet(path, null);
export const dbPush = async (path, value) => { const id = crypto.randomUUID(); await dbSet(path + '/' + id, value); return id; };
export const dbSubscribe = (path, callback) => {
  const refresh = () => dbGet(path).then(callback);
  refresh(); window.addEventListener('test-shows-changed', refresh);
  return () => window.removeEventListener('test-shows-changed', refresh);
};
export const dbSaveShowFields = async (key, before, changes) => {
  const current = await dbGet('shows/' + key);
  if (!current) throw Error('Show no longer available');
  const result = mergeShowFields(before, current, changes);
  await dbSet('shows/' + key, result);
  window.dispatchEvent(new Event('test-shows-changed'));
  return result;
};
export const dbImport2027 = async (updates) => { if (activeYear !== 2027) throw Error('wrong year'); const root = read(); for (const [path, value] of Object.entries(updates)) put(root, 'years/2027/' + path, value); localStorage.setItem('test-db', JSON.stringify(root)); };
export const schedulingDbGet = async () => null;
export const schedulingDbSet = async () => {};
export const schedulingDbUpdate = async () => {};
export const schedulingDbRemove = async () => {};
export const schedulingDbPush = async () => 'test-id';
export const uploadStorageFile = async () => 'test-file';
`;

const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_EXECUTABLE
  ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : { channel: process.env.BROWSER_CHANNEL || 'msedge' }) });
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await context.addInitScript((data) => {
    if (!localStorage.getItem('test-db')) localStorage.setItem('test-db', JSON.stringify(data));
  }, fixture);
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/src/lib/firebase.ts') return route.fulfill({ contentType: 'application/javascript', body: mock });
    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const waitText = async (text) => page.getByText(text, { exact: true }).first().waitFor({ timeout: 30000 });
  const origin = 'http://127.0.0.1:5173';
  const checkGuestDashboard = async (year) => {
    await waitText(`${year} Show Dashboard`);
    assert.equal(page.url(), `${origin}/?year=${year}`);
    assert.equal(await page.locator('input[type=password]').count(), 0);
    assert.equal(await page.getByText(/^(Account Login|Create account|Logout|EmailJS|Budget setting)$/i).count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('show-manager-auth-user')), null);
  };
  await page.goto(origin + '/?year=2027');
  await checkGuestDashboard(2027);
  await page.goto(origin + '/login?year=2026');
  await checkGuestDashboard(2026);
  await page.goto(origin + '/orders?year=2027');
  await page.getByRole('heading', { name: 'Orders & Sales', exact: true }).waitFor();
  await page.goto(origin + '/budget?year=2026');
  await waitText('Original 2026 Show');
  assert.equal(await page.getByRole('button', { name: 'Import Excel', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Export Excel', exact: true }).count(), 0);
  assert.equal(await page.locator('thead th').filter({ hasText: /^Month 2027$/ }).count(), 0);
  await page.getByRole('button', { name: '2027', exact: true }).click();
  await waitText('Awaiting 2027 data');
  await page.getByRole('row').filter({ hasText: 'Original 2026 Show' }).getByText('Geelong', { exact: true }).waitFor();
  await page.locator('thead th').filter({ hasText: /^Month 2027$/ }).waitFor();
  assert.equal(await page.getByText('Original 2026 Show', { exact: true }).count(), 1);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('test-db')).years[2027]), {});
  const templateDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download template' }).click();
  const template = await templateDownload;
  await template.saveAs(new URL('template.xlsx', out).pathname.replace(/^\/(\w:)/, '$1'));
  const templateBook = new ExcelJS.Workbook();
  await templateBook.xlsx.load(await fs.readFile(await template.path()));
  assert.equal(templateBook.worksheets[0].getCell('B8').text, '2026-12-10');
  assert.equal(templateBook.worksheets[0].getCell('C8').text, '2026-12-12');
  assert.equal(templateBook.worksheets[0].getCell('D7').text, 'Month 2027');
  assert.equal(templateBook.worksheets[0].getCell('F8').text, 'Geelong');
  await page.screenshot({ path: new URL('2027-empty.png', out).pathname.replace(/^\/(\w:)/, '$1'), fullPage: true });
  const row = { showId: '', showName: 'Imported 2027 Show', dealership: 'Frankston', internalSalesOrderNumber: '000123', startDate: '2027-01-15', finishDate: '2027-01-17', status: 'Not Started', showDuration: 3, totalBudget: 1000, dealerBudget: 600, factoryBudget: 400, actual: 900, dealerActual: 500, factoryActual: 400, chargeBack: 0, diff: -100, showTarget: 20, showSales: 10, salesByShowTeam: 6, salesByNetwork: 3, salesOffice: 1, contractNumber: '10', totalContractValue: 800000, clawBack: 0 };
  const upload = Buffer.from(await exportFinanceWorkbook([row]));
  await page.locator('input[type=file]').setInputFiles({ name: '2027.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: upload });
  await page.getByRole('button', { name: 'Import into 2027' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await waitText('Imported 2027 Show');
  await page.screenshot({ path: new URL('2027-imported.png', out).pathname.replace(/^\/(\w:)/, '$1'), fullPage: true });
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Excel', exact: true }).click();
  const downloaded = await downloadPromise;
  const downloadPath = await downloaded.path();
  const exported = await parseFinanceWorkbook(await fs.readFile(downloadPath));
  assert.equal(exported.length, 1);
  assert.equal(exported[0].showSales, 10);
  assert.equal(exported[0].internalSalesOrderNumber, '000123');
  assert.ok(exported[0].showId);
  // Round-trip the same workbook: update, never duplicate.
  await page.locator('input[type=file]').setInputFiles({ name: 'exported.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: await fs.readFile(downloadPath) });
  await page.getByRole('button', { name: 'Import into 2027' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('test-db')));
  assert.equal(Object.keys(stored.years[2027].shows).length, 1);
  assert.deepEqual(stored.shows, fixture.shows);
  assert.deepEqual(stored.showBudgets, fixture.showBudgets);
  assert.equal(await page.getByText('Original 2026 Show', { exact: true }).count(), 1);
  // Fill a retained name: the new 2027 row replaces its placeholder exactly once.
  await page.locator('input[type=file]').setInputFiles({ name: 'filled-name.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await exportFinanceWorkbook([{ ...row, showName: 'Original 2026 Show', internalSalesOrderNumber: '000456', startDate: '', finishDate: '', referenceStartDate2026: '2026-12-10', referenceFinishDate2026: '2026-12-12', month2027: 'November' }])) });
  await page.getByRole('button', { name: 'Import into 2027' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByText('Awaiting 2027 data', { exact: true }).waitFor({ state: 'hidden' });
  assert.equal(await page.getByText('Original 2026 Show', { exact: true }).count(), 1);
  await waitText('November');
  const plannedShow = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('test-db')).years[2027].shows).find((show) => show.name === 'Original 2026 Show'));
  assert.equal(plannedShow.month2027, 'November');
  assert.equal(plannedShow.startDate, '');
  assert.equal(plannedShow.referenceStartDate2026, '2026-12-10');
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await waitText('2027 Target Completion');
  assert.match(await page.locator('main').innerText(), /20/);
  await page.getByRole('button', { name: 'Show Calendar', exact: true }).click();
  await waitText('Imported 2027 Show');
  await page.getByRole('button', { name: 'Show Management', exact: true }).click();
  await waitText('Imported 2027 Show');
  // Check ordinary write access against the isolated Firebase fixture.
  await page.getByRole('button', { name: 'Add show', exact: true }).click();
  await page.getByRole('heading', { name: 'New Show', exact: true }).waitFor();
  const addedId = new URL(page.url()).pathname.split('/').at(-1);
  const addedShow = () => page.evaluate(id => JSON.parse(localStorage.getItem('test-db')).years[2027].shows[id], addedId);
  assert.equal((await addedShow()).name, 'New Show');
  await page.getByRole('button', { name: 'Show Management', exact: true }).click();
  await page.getByRole('button', { name: 'Edit details for New Show' }).click();
  await page.getByLabel('Dealership', { exact: true }).fill('Test dealer');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal((await addedShow()).dealership, 'Test dealer');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete New Show' }).click();
  await waitText('Show deleted successfully');
  assert.equal(await addedShow(), undefined);
  await page.reload();
  await waitText('Imported 2027 Show');
  await page.getByRole('button', { name: 'Finance Result', exact: true }).click();
  await waitText('Imported 2027 Show');
  await waitText('November');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('aside button').first().click();
  await page.waitForFunction(() => document.querySelector('aside').getBoundingClientRect().right <= 1 && parseFloat(getComputedStyle(document.querySelector('main').parentElement).marginLeft) === 0);
  await page.screenshot({ path: new URL('2027-mobile.png', out).pathname.replace(/^\/(\w:)/, '$1'), fullPage: true });
  await page.getByRole('button', { name: '2026', exact: true }).click();
  await waitText('Original 2026 Show');
  assert.equal(await page.getByRole('button', { name: 'Import Excel', exact: true }).count(), 0);
  assert.equal(await page.getByText('Imported 2027 Show', { exact: true }).count(), 0);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('test-account-access')), null);

  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(origin + '/emailjs?year=2027');
  await waitText('Admin sign in');
  assert.equal(await page.getByText(/^(EmailJS Settings|Create account)$/i).count(), 0);
  const username = page.getByLabel('Username', { exact: true });
  const password = page.getByLabel('Password', { exact: true });
  assert.equal(await username.inputValue(), '');
  assert.equal(await password.inputValue(), '');
  await username.fill(fixture.authAccounts.staff.username);
  await password.fill(fixture.authAccounts.staff.password);
  await password.press('Enter');
  await waitText('Invalid admin username or password.');
  assert.equal(await page.getByText('EmailJS Settings', { exact: true }).count(), 0);
  await username.fill(fixture.authAccounts.admin.username);
  await password.fill(fixture.authAccounts.admin.password);
  await password.press('Enter');
  await waitText('EmailJS Settings');
  await page.getByRole('button', { name: 'Logout', exact: true }).click();
  await checkGuestDashboard(2027);
  assert.deepEqual(errors, []);
  console.log('PASS: account-free access, legacy login redirect, year isolation, finance import/export, mobile, admin sign-in and logout.');
} finally { await browser.close(); }
