import { test, expect } from '@playwright/test'

test('Crear, consultar y activar un clúster sin cambiar el servidor al seleccionarlo', async ({ page }) => {
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('＋ Agregar servidor').click()
  await page.getByLabel('Nombre del perfil').fill('Aurora Ascended')
  await page.getByLabel('Scorched Earth').check()
  await page.getByLabel('Aberration').check()
  await button('Crear perfil').click()
  await expect(page.locator('.server-summary')).toContainText('The Island · Scorched Earth · Aberration')
  await expect(page.locator('.sessions button').first()).toContainText('Activo')
  await button('Clústeres').click()
  await expect(page.locator('.sessions button')).toHaveCount(1)
  await button('Ver configuración ›').click()
  await button('‹ Servidores').click()
  await page.reload()
  await expect(page.locator('.sessions button[aria-pressed=true]')).toContainText('Aurora Ascended')
  await page.getByRole('searchbox').fill('aberration')
  await expect(page.locator('.sessions button')).toHaveCount(1)
})

for (const cluster of [false, true]) {
  test('Iniciar desde la lista ' + (cluster ? 'un clúster' : 'un servidor'), async ({ page }) => {
    await page.goto('/')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('＋ Agregar servidor').click()
    await page.getByLabel('Nombre del perfil').fill('Aurora')
    if (cluster) await page.getByLabel('Aberration').check()
    await button('Crear perfil').click()
    await button(cluster ? '▶ Iniciar clúster' : '▶ Iniciar servidor').click()
    await expect(button('Puertos en uso')).toBeDisabled()
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem('ark-preview-profiles')!))
    expect(state.active).toBe(state.profiles[1].id)
    expect(state.running.default).toBeUndefined()
    expect(state.running[state.active]).toHaveLength(cluster ? 2 : 1)
  })
}

for (const viewport of [{ width: 1366, height: 720 }, { width: 1000, height: 570 }]) {
  test('Ajustes accesibles sin desplazamiento a ' + viewport.width, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    await page.setViewportSize(viewport)
    await page.goto('/')
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    await click('Ver configuración ›')
    await expect(page.getByTestId('arks-server-name')).toBeVisible()
    const main = page.locator('.editor-content')
    const fits = async () => {
      await expect(main.getByText('Loading…')).toBeHidden()
      expect(await main.evaluate(el =>
        el.getBoundingClientRect().bottom <= document.querySelector('.fixed.bottom-0')!.getBoundingClientRect().top &&
        document.body.scrollHeight <= innerHeight && document.body.scrollWidth <= innerWidth
      )).toBe(true)
    }
    await fits()
    for (const name of ['Mapas y clúster', 'Conexión', 'Reglas de juego', 'Jugador', 'Criaturas', 'Estructuras',
      'Mundo', 'Partida', 'Avanzado', 'PvE', 'PvP', 'Mundo y crianza', 'Salvajes', 'Domados', 'Jugador',
      'XP', 'Otros', 'Mods', 'Activos', 'Catálogo', 'Engramas', 'Rendimiento']) {
      await click(name)
      await fits()
      const panel = main.locator('.result-panel')
      if (!await panel.count()) continue
      const total = Number((await panel.locator('h3').innerText()).match(/·\s*(\d+)/)?.[1])
      expect(total).toBeGreaterThan(0)
      if (['Domados', 'Salvajes'].includes(name)) expect(total).toBe(10)
      if (name === 'XP') expect(total).toBe(11)
      const previous = panel.getByRole('button', { name: 'Página anterior' })
      while (await previous.count() && await previous.isEnabled()) await previous.click()
      let seen = await panel.locator('.setting-cell').count()
      while (seen < total) {
        await click('Página siguiente')
        await fits()
        seen += await panel.locator('.setting-cell').count()
      }
      expect(seen).toBe(total)
    }
    await page.keyboard.press('Control+k')
    const search = page.getByRole('searchbox', { name: 'Buscar ajustes' })
    await expect(search).toBeFocused()
    await search.fill('puerto')
    const port = page.getByTestId('arks-game-port')
    await port.getByText('7777').click()
    await port.locator('input').fill('7787')
    await port.locator('input').press('Enter')
    await expect(port).toContainText('7787')
    await page.keyboard.press('Control+z')
    await expect(port).toContainText('7777')
    await page.keyboard.press('Control+y')
    await expect(port).toContainText('7787')
    await click('Opciones')
    await expect(page.locator('.options-body')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.options-body')).toBeHidden()
    expect(errors).toEqual([])
  })
}

test('Opciones conserva el marco y la navegación al cambiar de apartado', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Ver configuración ›' }).click()
  await page.getByRole('button', { name: 'Opciones', exact: true }).click()
  const sheet = page.locator('.options-sheet')
  const tabs = sheet.getByRole('tab')
  const sections = sheet.locator('.options-sections nav button')
  const positions = () => sheet.evaluate(el =>
    [el, ...el.querySelectorAll('[role=tab], :scope > :last-child button')].map(node => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return [x, y, width, height]
    })
  )
  for (const size of [{ width: 1000, height: 570 }, { width: 1366, height: 696 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size)
    await tabs.first().click()
    await expect(sections).toHaveCount(11)
    await expect(tabs).toHaveCount(9)
    const fits = async () => {
      expect(await sheet.locator('.options-body').evaluate(body =>
        body.scrollHeight <= body.clientHeight && body.scrollWidth <= body.clientWidth &&
        Array.from(body.querySelectorAll('.option-flow')).every(el => el.scrollHeight <= el.clientHeight)
      )).toBe(true)
    }
    const frame = await positions()
    const sidebar = await sections.all()
    const bounds = await Promise.all(sidebar.map(button => button.boundingBox()))
    for (const button of sidebar) {
      await button.click()
      await expect(button).toHaveAttribute('aria-current', 'page')
      await fits()
      expect(await positions()).toEqual(frame)
      expect(await Promise.all(sidebar.map(item => item.boundingBox()))).toEqual(bounds)
    }
    for (const tab of await tabs.all()) {
      await tab.click()
      await expect(tab).toHaveAttribute('aria-selected', 'true')
      await fits()
      expect(await positions()).toEqual(frame)
    }
  }
})

test('Rendimiento sin datos y navegación por archivos largos', async ({ page }) => {
  await page.setViewportSize({width: 1000, height: 570})
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Ver configuración ›')
  await click('Rendimiento')
  await expect(page.locator('.graphs')).toContainText('Inicia el servidor')
  await expect(page.locator('.graphs')).not.toContainText('Reuniendo')
  await click('Opciones')
  const modal = page.getByRole('dialog')
  const tab = (name: string) => modal.getByRole('tab', { name }).click()
  await tab('Copias')
  for (const b of await modal.locator('.backup-list button').all()) {
    await b.click()
    await expect(b).toHaveAttribute('aria-pressed','true')
    expect(await modal.locator('.options-body').evaluate(el => el.scrollHeight - el.clientHeight)).toBe(0)
  }
  await tab('Archivos INI')
  await expect(modal.getByText('GameUserSettings.ini', {exact:true})).toBeVisible()
  await click('Página siguiente')
  const flow = modal.locator('.file-view .option-flow')
  expect(await flow.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
  await modal.getByPlaceholder('Buscar claves o valores…').fill('RCONPort')
  await expect(flow).toContainText('RCONPort')
  await expect(flow).not.toContainText('ServerPassword')
  await modal.getByPlaceholder('Buscar claves o valores…').fill('')
  await click('Editar texto')
  const editor = modal.locator('textarea')
  const full = await editor.inputValue()
  await click('Página siguiente')
  await expect.poll(() => editor.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  await expect(editor).toHaveValue(full)
  await click('Cancelar')
  await click('Formulario')
  await expect(modal.locator('.form-block').first()).toBeVisible()
  await click('Página siguiente')
  expect(await modal.locator('.form-workspace .option-flow').evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
})

test('La X usa la bandeja por defecto y conserva la opción de salir al reiniciar', async ({ page }) => {
  await page.goto('/')
  const open = async () => {
    for (const name of ['Ver configuración ›', 'Opciones', 'Inicio y cierre']) {
      await page.getByRole('button', { name, exact: true }).click()
    }
  }
  const tray = page.getByRole('radio', { name: /Minimizar a la bandeja/ })
  const exit = page.getByRole('radio', { name: /Cerrar el gestor por completo/ })
  await open()
  const startup = page.getByRole('checkbox', { name: /Iniciar con Windows/ })
  await expect(tray).toBeChecked()
  await expect(startup).toBeChecked()
  await startup.uncheck()
  await expect(startup).not.toBeChecked()
  await exit.check()
  await page.reload()
  await open()
  await expect(exit).toBeChecked()
  await expect(startup).toBeEnabled()
  await expect(startup).not.toBeChecked()
  await startup.check()
  await tray.check()
  await page.reload()
  await open()
  await expect(tray).toBeChecked()
  await expect(startup).toBeChecked()
})

test('Inicio automático solo para el perfil marcado, sin cambiar el activo', async ({ page }) => {
  await page.goto('/')
  const toggle = page.getByLabel('Iniciar con el gestor')
  await expect(toggle).not.toBeChecked()
  await page.getByRole('button', { name: '＋ Agregar servidor' }).click()
  await page.getByLabel('Nombre del perfil').fill('Inicio')
  await page.getByLabel('Aberration').check()
  await page.getByRole('button', { name: 'Crear perfil' }).click()
  await expect(page.locator('.server-summary')).toContainText('Aberration')
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await expect(toggle).toBeChecked()
  await page.reload()
  await expect(toggle).toBeEnabled()
  await expect(toggle).not.toBeChecked()
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('ark-preview-profiles')!))
  expect(state.active).toBe('default')
  expect(state.running.default).toBeUndefined()
  expect(state.running[state.profiles[1].id]).toHaveLength(2)
  await page.locator('.sessions button').last().click()
  await expect(toggle).toBeChecked()
  await toggle.uncheck()
  await expect(toggle).not.toBeChecked()
})

test('Catálogo por enlace e ID sin mezclar la caché antigua', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('ark-mods-name-cache', JSON.stringify({
    state: { modCache: { '988797': { name: 'Nombre antiguo' } } },
  })))
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Ver configuración ›')
  await click('Mods')
  await click('Catálogo')
  await page.locator('.mod-setup input[type=password]').fill('preview-fixture')
  await click('GUARDAR Y CARGAR MODS')
  const search = page.getByPlaceholder('Buscar por nombre, ID o enlace de CurseForge…')
  await search.fill('https://www.curseforge.com/ark-survival-ascended/mods/ark-omega-ascended/files/123')
  await expect(page.getByText('Ark Omega Ascended', {exact:true})).toBeVisible()
  await expect(page.getByText('Super Spyglass Plus', {exact:true})).toHaveCount(0)
  await search.fill('947033')
  await expect(page.getByText('Awesome Spyglass!', {exact:true})).toBeVisible()
  await expect(page.getByText('Ark Omega Ascended', {exact:true})).toHaveCount(0)
  await page.getByPlaceholder('ej: 928988').fill('1234567')
  await page.getByPlaceholder('ej: 928988').press('Enter')
  await expect(page.getByText(/ID no disponible/)).toBeVisible()
  await page.getByPlaceholder('ej: 928988').fill('988797')
  await page.getByPlaceholder('ej: 928988').press('Enter')
  await expect(page.getByPlaceholder('ej: 928988')).toHaveValue('')
  await click('Activos')
  await expect(page.getByText('Ark Omega Ascended', {exact:true})).toBeVisible()
  await expect(page.getByText('Nombre antiguo')).toHaveCount(0)
  await click('Instalar o actualizar')
  await expect(page.getByText(/Vista previa · Sin descargas/)).toBeVisible()
  await click('Analizar con Defender')
  await expect(page.getByText(/Vista previa · El análisis/)).toBeVisible()
  await expect(page.getByRole('button', {name: /Inspección aislada/})).toBeEnabled()
})
