import { expect, test, type Browser, type Page } from '@playwright/test';

const API = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const CLAVE = 'clave1234';

async function ingresar(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

async function sesion(browser: Browser, email: string, password: string) {
  const page = await (await browser.newContext()).newPage();
  await ingresar(page, email, password);
  return page;
}

const entregasHoy = async (page: Page) => {
  await page.goto('/panel');
  const tarjeta = page.locator('li', { hasText: 'Entregas realizadas hoy' });
  return Number((await tarjeta.locator('p').nth(1).innerText()).trim());
};

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

test('flujo principal: admin, vendedor, pedido, entregas y ventas', async ({ browser }) => {
  const vivo = await fetch(`${API}/auth/v1/health`).then((r) => r.ok, () => false);
  test.skip(!vivo, 'Supabase no está disponible: ejecute `npx supabase start` (requiere Docker) y vuelva a correr la prueba.');

  // Nombres únicos por corrida para poder repetir la prueba sobre una base con datos.
  const sufijo = Date.now().toString(36);
  const tipo = `E2E${sufijo}`;
  const producto = `${tipo} Grande`;
  const ciudad = `Talca ${sufijo}`;
  const emailVendedor = `vendedor-${sufijo}@test.cl`;
  const telefono = `9${String(Date.now()).slice(-8)}`;

  // 1. Admin: producto, stock inicial y vendedor, todo por la interfaz.
  const admin = await sesion(browser, 'admin@test.cl', CLAVE);
  await admin.goto('/configuracion?tab=tipos');
  await admin.getByLabel('Nuevo (tipo de flor)').fill(tipo);
  await admin.getByRole('button', { name: 'Agregar' }).click();
  await admin.getByRole('button', { name: 'Agregar' }).waitFor();
  await expect(admin.locator(`input[value="${tipo}"]`)).toBeVisible();

  await admin.goto('/configuracion?tab=ciudades');
  await admin.getByLabel('Nuevo (ciudad)').fill(ciudad);
  await admin.getByRole('button', { name: 'Agregar' }).click();
  await expect(admin.locator(`input[value="${ciudad}"]`)).toBeVisible();

  await admin.goto('/configuracion?tab=productos');
  await admin.getByRole('button', { name: 'Crear todas las combinaciones faltantes' }).click();
  const tarjeta = admin.locator('form', { has: admin.getByText(producto, { exact: false }) });
  await tarjeta.getByLabel('Costo').fill('500');
  await tarjeta.getByLabel('Precio').fill('1000');
  await tarjeta.getByRole('button', { name: 'Guardar' }).click();
  await admin.waitForURL(/configuracion/);
  await expect(admin.locator('form', { has: admin.getByText(producto) }).getByLabel('Costo')).toHaveValue('500');

  await admin.goto(`/inventario?tipo=${tipo}&tamano=Grande`);
  const fila = admin.locator('tr', { hasText: producto });
  await fila.getByRole('button', { name: 'Stock inicial' }).click();
  const dlg = admin.locator('dialog[open]');
  await dlg.getByLabel('Cantidad').fill('50');
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await expect(fila.locator('td').nth(2)).toHaveText('50');

  await admin.goto('/configuracion?tab=usuarios');
  await admin.getByLabel('Nombre').first().fill(`Vendedor ${sufijo}`);
  await admin.getByLabel('Correo').fill(emailVendedor);
  await admin.getByLabel('Contraseña (mín. 8)').fill(CLAVE);
  await admin.getByRole('button', { name: 'Crear usuario' }).click();
  await expect(admin.getByText(`Vendedor ${sufijo}`).first()).toBeVisible();

  // 2. Vendedor: cliente nuevo desde el pedido, 10 unidades con pago inicial de 4000.
  const vend = await sesion(browser, emailVendedor, CLAVE);
  const antes = await entregasHoy(vend);
  await vend.goto('/pedidos/nuevo');
  await vend.getByLabel('Teléfono del cliente').fill(telefono);
  await vend.getByLabel('Teléfono del cliente').blur();
  const nuevo = vend.locator('div', { hasText: 'Cliente nuevo' }).last();
  await nuevo.getByLabel('Nombre').fill('Cliente Prueba');
  await nuevo.getByLabel('Ciudad').selectOption({ label: ciudad });
  await nuevo.getByRole('button', { name: 'Crear cliente' }).click();
  const forzar = vend.getByRole('button', { name: 'Crear de todas formas' });
  const encontrado = vend.getByRole('status');
  await forzar.or(encontrado).first().waitFor();
  if (await forzar.isVisible()) await forzar.click();
  await expect(encontrado).toContainText('Cliente Prueba');

  await vend.getByLabel('Dirección de entrega').fill('Calle 1 #123');
  await vend.getByLabel('Producto').selectOption({ label: producto });
  await vend.getByLabel('Cantidad').fill('10');
  await vend.getByLabel('Pago inicial (opcional)').fill('4000');
  await vend.getByRole('button', { name: 'Guardar pedido' }).click();
  await vend.waitForURL(/\/pedidos\/\d+$/);
  const numeroId = vend.url().split('/').pop()!;

  // 3. Inventario y saldo del pedido.
  await expect(vend.getByText('Saldo:')).toContainText('$6.000');
  await expect(vend.locator('span', { hasText: new RegExp('^Parcial$') })).toBeVisible();
  const numero = (await vend.getByRole('heading', { level: 1 }).innerText()).replace(/\D/g, '');
  await vend.goto(`/inventario?tipo=${tipo}&tamano=Grande`);
  const inv = vend.locator('tr', { hasText: producto }).locator('td');
  await expect(inv.nth(2)).toHaveText('50');
  await expect(inv.nth(3)).toHaveText('10');
  await expect(inv.nth(4)).toHaveText('40');

  // 4. Entrega parcial de 4.
  const entrega = () => vend.locator('li', { hasText: `#${numero} ` }).filter({ has: vend.getByRole('button', { name: 'Entregado', exact: true }) });
  await vend.goto('/entregas?ver=todas');
  await entrega().getByRole('button', { name: 'Entregado', exact: true }).click();
  await vend.getByRole('dialog').getByRole('spinbutton').fill('4');
  await vend.getByRole('button', { name: 'Confirmar' }).click();
  await expect(entrega()).toContainText('6 pendientes de 10');
  await vend.goto(`/pedidos/${numeroId}`);
  await expect(vend.locator('span', { hasText: new RegExp('^Parcial$') })).toBeVisible();
  await vend.goto(`/inventario?tipo=${tipo}&tamano=Grande`);
  await expect(vend.locator('tr', { hasText: producto }).locator('td').nth(2)).toHaveText('46');

  // 5. Resto: el pedido queda entregado y el panel suma una entrega.
  await vend.goto('/entregas?ver=todas');
  await entrega().getByRole('button', { name: 'Entregado', exact: true }).click();
  await vend.getByRole('button', { name: 'Confirmar' }).click();
  await expect(vend.locator('li', { hasText: `#${numero} ` })).toContainText('10 entregadas');
  await vend.goto(`/pedidos/${numeroId}`);
  await expect(vend.locator('span', { hasText: new RegExp('^Entregado$') })).toBeVisible();
  expect(await entregasHoy(vend)).toBe(antes + 1);

  // 6. Admin: ventas del día para este producto y cobrado en el detalle del pedido.
  await admin.goto(`/ventas?tipo=personalizado&desde=${hoy()}&hasta=${hoy()}`);
  const porProducto = admin.locator('div', { has: admin.getByRole('heading', { name: 'Por producto' }) }).last();
  const filaVenta = porProducto.locator('tr', { hasText: producto });
  await expect(filaVenta).toContainText('$10.000');
  await expect(filaVenta).toContainText('$5.000');
  await admin.goto(`/pedidos/${numeroId}`);
  await expect(admin.getByText('Pagado:')).toContainText('$4.000');
});
