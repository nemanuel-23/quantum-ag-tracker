# Purchase orders + "not invoiced carried into the new year" — on the post-season-reset data.
import json, sys, asyncio, re
from playwright.async_api import async_playwright, expect
DATA = json.load(open(sys.argv[1] if len(sys.argv) > 1 else '/tmp/after.json'))
URL = 'http://127.0.0.1:8080/index.local.html'
async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1366, 'height': 900})
        await ctx.add_init_script("if(!localStorage.getItem('qat_data_v7')) localStorage.setItem('qat_data_v7', " + json.dumps(json.dumps(DATA)) + ")")
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        modal = pg.locator('.modal')
        inv = lambda pid: pg.evaluate("pid => JSON.parse(localStorage.getItem('qat_data_v7')).inventory[pid]", pid)
        row = lambda name: pg.locator('tbody tr', has=pg.locator('td.first-cell', has_text=re.compile('^' + re.escape(name))))

        # Not-invoiced orders from FY2026 must be listable from the FY2027 Orders page
        await pg.goto(URL + '#/dashboard'); await pg.wait_for_timeout(400)
        n = int(await pg.locator('.kpi', has_text='Not Invoiced').locator('.kpi-value').inner_text())
        await pg.locator('.kpi', has_text='Not Invoiced').click()
        await pg.get_by_role('button', name=re.compile('Select & mark invoiced')).click(); await pg.wait_for_timeout(300)
        listed = await pg.locator('tbody tr td.first-cell').count()
        assert n == 3 and listed == 3, (n, listed); print('PASS dashboard Not Invoiced (3) → Orders lists the same 3')
        for i in range(3): await pg.locator('tbody tr input[type=checkbox]').nth(i).check()
        await pg.get_by_role('button', name='Mark invoiced').click(); await pg.wait_for_timeout(300)
        await pg.goto(URL + '#/dashboard'); await pg.wait_for_timeout(300)
        assert await pg.locator('.kpi', has_text='Not Invoiced').locator('.kpi-value').inner_text() == '0'; print('PASS bulk-invoiced → Dashboard shows 0')

        # Purchase order: create → on order (not available) → partial receive → full receive
        await pg.goto(URL + '#/inventory'); await pg.wait_for_timeout(300)
        await pg.get_by_role('button', name=re.compile('Purchase orders')).click()
        await pg.get_by_role('button', name='New purchase order').click()
        pick = modal.locator('.combo input')
        await pick.fill('amino tote'); await pick.press('Enter'); await pg.keyboard.type('265')
        await pick.fill('blg 2'); await pick.press('Enter'); await pg.keyboard.type('50')
        await modal.get_by_role('button', name='Create PO').click(); await pg.wait_for_timeout(300)
        await expect(pg.locator('td.first-cell', has_text='PO-2027-001')).to_be_visible(); print('PASS PO created with number PO-2027-001')
        await pg.get_by_role('button', name=re.compile('^Stock')).click(); await pg.wait_for_timeout(200)
        r = row('Amino - Tote')
        cells = await r.locator('td').all_inner_texts()
        assert cells[1] == '155' and cells[3] == '155' and cells[4] == '+265', cells; print('PASS on order shows +265; on hand/available unchanged (155)')

        await pg.get_by_role('button', name=re.compile('Purchase orders')).click()
        await pg.locator('tbody tr', has_text='PO-2027-001').get_by_role('button', name='Receive').click()
        lines = modal.locator('.line-list .line')
        await lines.filter(has_text='BLG').locator('input.qty').fill('20')
        await modal.get_by_role('button', name='Receive into stock').click(); await pg.wait_for_timeout(300)
        await expect(pg.locator('tbody tr', has_text='PO-2027-001').locator('.tag', has_text='Partly received')).to_be_visible()
        await pg.get_by_role('button', name=re.compile('^Stock')).click(); await pg.wait_for_timeout(200)
        a = await row('Amino - Tote').locator('td').all_inner_texts(); bl = await row('BLG - 2.5 Gal').locator('td').all_inner_texts()
        assert a[1] == '420' and a[3] == '420' and a[4] == '—' and bl[1] == '80' and bl[4] == '+30', (a, bl); print('PASS partial receive: Amino 420 available, BLG 80 + 30 still on order')
        await pg.get_by_role('button', name=re.compile('Purchase orders')).click()
        await pg.locator('tbody tr', has_text='PO-2027-001').get_by_role('button', name='Receive').click()
        await modal.get_by_role('button', name='Receive into stock').click(); await pg.wait_for_timeout(300)
        await pg.get_by_role('button', name=re.compile('^All')).click()
        await expect(pg.locator('tbody tr', has_text='PO-2027-001').locator('.tag', has_text='Received')).to_be_visible()
        adds = (await inv('blg'))['additions']
        assert [x['qty'] for x in adds if x.get('poId')] == [20, 30] and all('PO-2027-001' in x['note'] for x in adds if x.get('poId')); print('PASS fully received; receipts tagged PO-2027-001 in stock history')
        print('JS errors:', errs or 'none'); await b.close()
asyncio.run(run())
