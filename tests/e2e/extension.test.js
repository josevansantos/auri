// Carrega a extensão de verdade no Chromium. O cabo é simulado: o Playwright não tem HID.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dist = fileURLToPath(new URL('../../dist', import.meta.url));
let context;
let origin;

before(async () => {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    viewport: { width: 1120, height: 800 },
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  origin = worker.url().split('/').slice(0, 3).join('/');
});

after(() => context?.close());

function plugFakeCable() {
  class FakeCable extends EventTarget {
    vendorId = 0x3302;
    productId = 0x8902;
    productName = 'Kuba Auri';
    opened = false;
    tag = 101;
    async open() {
      this.opened = true;
    }
    async sendReport(reportId, data) {
      if (data.length === 5 && data[0] === 1) this.tag = data[1];
      if (data[0] !== 0x80) return;
      const bytes = new Uint8Array(31);
      bytes.set([0x80, this.tag]);
      const event = Object.assign(new Event('inputreport'), { reportId, data: new DataView(bytes.buffer) });
      setTimeout(() => this.dispatchEvent(event));
    }
  }
  const cable = new FakeCable();
  navigator.hid.getDevices = async () => [cable];
}

test('conecta, grava uma curva e passa a reconhecê-la', async () => {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/index.html`);
  await page.evaluate(plugFakeCable);
  await page.getByRole('button', { name: 'Conectar' }).click();
  await page.getByRole('heading', { level: 1, name: 'Gravada sem a extensão' }).waitFor();
  await page.locator('[data-id="harman"]').click();
  await page.getByRole('button', { name: 'Gravar no fone' }).click();
  await page.getByRole('heading', { level: 1, name: 'Harman IE 2019' }).waitFor();
  assert.deepEqual(errors, []);
  await page.close();
});

test('entra no site da Kuba antes dos scripts dele, e em nenhum outro', async () => {
  // O site verdadeiro não é acessado: a página abaixo o substitui.
  const html = `<script>window.early = !/native code/.test(HIDDevice.prototype.sendReport)</script>`;
  await context.route('https://**/*', (route) => route.fulfill({ contentType: 'text/html', body: html }));
  const page = await context.newPage();
  await page.goto('https://equalizador.kuba.audio/');
  assert.equal(await page.evaluate(() => window.early), true);
  await page.goto('https://example.com/');
  assert.equal(await page.evaluate(() => window.early), false);
  await page.close();
});
