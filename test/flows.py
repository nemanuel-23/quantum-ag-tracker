# End-to-end workflow tests in a real browser against the real (Nov 3) data, local mode.
# Each step asserts on what the user would see. Run: python3 test/flows.py [phone]
import json, sys, asyncio, re
from playwright.async_api import async_playwright, expect

DATA = json.load(open('fixtures/data.json'))
URL = 'http://127.0.0.1:8080/index.local.html'
PHONE = 'phone' in sys.argv
results = []
def ok(name): results.append('PASS ' + name); print('PASS', name, flush=True)

async def ledger(pg, pid):
    return await pg.evaluate("pid => { const d = JSON.parse(localStorage.getItem('qat_data_v7')); return d; }", pid)

async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        vp = {'width': 390, 'height': 844} if PHONE else {'width': 1366, 'height': 900}
        ctx = await b.new_context(viewport=vp, is_mobile=PHONE, has_touch=PHONE)
        await ctx.add_init_script("if(!localStorage.getItem('qat_data_v7')) localStorage.setItem('quantumag_data', " + json.dumps(json.dumps(DATA)) + ")")
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(URL + '#/orders'); await pg.wait_for_timeout(400)
        modal = pg.locator('.modal')

        # 1 — New order with type-ahead products (item 6)
        await pg.get_by_role('button', name=re.compile('New order', re.I)).first.click()
        await modal.locator('.combo input').first.fill('Zz Test Farm')
        await pg.get_by_text('+ Add “Zz Test Farm”').click()
        pick = modal.locator('.combo input').last
        await pick.fill('amino tote'); await pick.press('Enter')
        await pg.keyboard.type('10'); await pg.keyboard.press('Enter')
        await pick.fill('defend fs'); await pick.press('Enter'); await pg.keyboard.type('2')
        await expect(modal.get_by_text('On this order').or_(modal.get_by_text('Products (2)'))).to_be_visible()
        await modal.get_by_role('button', name='Create order').click()
        await expect(pg.locator('.lcard .title' if PHONE else 'tbody td', has_text='Zz Test Farm').first).to_be_visible(); ok('create order via type-ahead product search')

        # 1b — product order in picker is A–Z
        await pg.get_by_role('button', name=re.compile('New order', re.I)).first.click()
        await modal.locator('.combo input').first.fill('Zz Test Farm'); await pg.keyboard.press('Enter')
        await modal.locator('.combo input').last.click()
        names = await modal.locator('.combo-item .ellipsis').all_inner_texts()
        assert names == sorted(names, key=lambda s: s.lower()), names[:6]; ok('product picker sorted A–Z')
        await modal.locator('.combo input').last.fill('amino 2'); await pg.keyboard.press('Enter'); await pg.keyboard.type('5')
        await modal.get_by_role('button', name='Create order').click(); await pg.wait_for_timeout(200)

        # 2 — Deliver from order row (item 2) → second order of same customer is listed too (item 3)
        row = pg.locator('.lcard' if PHONE else 'tbody tr', has_text='Zz Test Farm').first
        await row.get_by_role('button', name='Deliver').click()
        await expect(modal.get_by_text('Orders on this delivery')).to_be_visible()
        picks = modal.locator('.pick')
        assert await picks.count() == 2, await picks.count()
        checked = [await picks.nth(i).locator('input').is_checked() for i in range(2)]
        assert sorted(checked) == [False, True], checked
        await picks.locator('input:not(:checked)').check(); await pg.wait_for_timeout(100)
        lines = modal.locator('.line-list .line')
        assert await lines.count() == 3, await lines.count(); ok('deliver from order row; other open orders for customer selectable')
        # over-deliver Amino tote by 2 (item 3.1)
        amino = lines.filter(has_text='Amino - Tote')
        await amino.locator('input.qty').fill('12')
        await expect(modal.get_by_text('+2 over ordered.')).to_be_visible()
        # notes (7), extra product (8)
        await modal.get_by_role('button', name=re.compile("not on the order")).click()
        await modal.locator('.card .combo input').fill('blg'); await pg.keyboard.press('Enter'); await pg.keyboard.type('3')
        await modal.locator('textarea').first.fill('Left by west bin')
        # signature (9): draw on both pads
        for i in range(2):
            c = modal.locator('.sigpad canvas').nth(i); await c.scroll_into_view_if_needed(); bb = await c.bounding_box()
            await pg.mouse.move(bb['x'] + 20, bb['y'] + 60); await pg.mouse.down(); await pg.mouse.move(bb['x'] + 120, bb['y'] + 40, steps=8); await pg.mouse.move(bb['x'] + 200, bb['y'] + 90, steps=8); await pg.mouse.up()
        await modal.get_by_role('button', name=re.compile('Record')).click()
        await expect(modal.get_by_text('Delivery recorded ✓')).to_be_visible()
        await expect(modal.get_by_text('Left by west bin')).to_be_visible()
        assert await modal.locator('img.sig-img').count() == 2; ok('delivery with overage, extra product, notes, drawn signatures → ticket')
        await modal.get_by_role('button', name='Done').click()

        d = await ledger(pg, None)
        dels = [x for x in d['deliveries'] if x['customer'] == 'Zz Test Farm']
        orders = [o for o in d['orders'] if o['customer'] == 'Zz Test Farm']
        tot = {}
        for x in dels:
            for k, v in x['products'].items(): tot[k] = tot.get(k, 0) + v
        assert tot == {'amino-tote': 12, 'defend-sb': 2, 'amino-25': 5, 'blg': 3}, tot
        assert any(o['products'].get('blg') == 3 for o in orders), 'extra written onto order'
        assert all(o['status'] == 'paid' for o in orders), [o['status'] for o in orders]; ok('allocation across 2 orders correct; statuses → Paid & Delivered; extra added to order')

        # 3 — Dashboard flags overage; weigh back resolves it (item 14)
        await pg.goto(URL + '#/dashboard'); await pg.wait_for_timeout(300)
        ex = pg.locator('.attention tr', has_text='Zz Test Farm')
        await expect(ex).to_be_visible(); ok('over-delivery shows on Dashboard')
        await ex.get_by_role('button', name=re.compile('Weigh back')).click()
        await expect(modal.locator('.line-list')).to_contain_text('Amino - Tote')
        await modal.get_by_role('button', name='Record return').click(); await pg.wait_for_timeout(200)
        assert await pg.locator('.attention tr', has_text='Zz Test Farm').count() == 0; ok('weigh-back return clears the over-delivery')

        # 4 — Bulk mark invoiced (item 4)
        await pg.goto(URL + '#/orders'); await pg.wait_for_timeout(300)
        await pg.locator('.search input').fill('Zz Test')
        boxes = pg.locator(('.lcard' if PHONE else 'tbody tr') + ' input[type=checkbox]')
        for i in range(await boxes.count()): await boxes.nth(i).check()
        await pg.get_by_role('button', name='Mark invoiced').click(); await pg.wait_for_timeout(200)
        d = await ledger(pg, None)
        assert all(o['invoiced'] and o.get('invoicedAt') for o in d['orders'] if o['customer'] == 'Zz Test Farm'); ok('bulk mark invoiced (with invoiced date)')

        # 5 — Inventory: product click opens orders (item 10) + math visible (item 11)
        await pg.goto(URL + '#/inventory'); await pg.wait_for_timeout(300)
        await pg.locator('.search input').fill('defend fs')
        await pg.locator(('.lcard' if PHONE else 'tbody tr'), has_text='Defend FS').first.click()
        await expect(modal.get_by_text('Zz Test Farm')).to_be_visible()
        await expect(modal.get_by_text('Tate Emanuel')).to_be_visible(); ok('inventory product → every order with it (incl. not-on-order delivery)')
        await modal.get_by_role('button', name=re.compile('Stock history')).click()
        await expect(modal.locator('td', has_text='Bulk addition').first).to_be_visible(); ok('stock history with running balance')
        await modal.get_by_role('button', name='Done').click()

        # 6 — Receive stock by search (item 12)
        await pg.get_by_role('button', name='Receive stock').click()
        await modal.locator('.combo input').fill('meltdown tote'); await pg.keyboard.press('Enter'); await pg.keyboard.type('40')
        await modal.get_by_role('button', name='Add to stock').click(); await pg.wait_for_timeout(200)
        d = await ledger(pg, None)
        assert d['inventory']['meltdown-tote']['additions'][-1]['qty'] == 40; ok('receive stock via search')

        # 7 — Customer phone (5.1) + groups at bottom (5)
        await pg.goto(URL + '#/customer/Zz%20Test%20Farm'); await pg.wait_for_timeout(300)
        await pg.get_by_role('button', name='+ Add phone').click()
        await modal.locator('input[type=tel]').first.fill('4025550123'); await modal.locator('input[type=tel]').first.blur()
        await modal.get_by_role('button', name='Save').click()
        await expect(pg.locator('a.tag', has_text='(402) 555-0123')).to_be_visible(); ok('add phone to customer (auto-formatted)')
        await pg.goto(URL + '#/customers'); await pg.wait_for_timeout(300)
        main_y = (await pg.locator('.card.has-cards').bounding_box())['y']
        grp_y = (await pg.get_by_text('Customer groups').bounding_box())['y']
        assert grp_y > main_y; ok('groups render below the customer list')

        # 8 — Pump totals on dashboard + customers (13)
        await pg.goto(URL + '#/dashboard'); await pg.wait_for_timeout(200)
        await expect(pg.get_by_text('Still on farms')).to_be_visible(); ok('pump totals on dashboard')

        # 9 — Edit + delete a delivery with Undo
        await pg.goto(URL + '#/deliveries'); await pg.wait_for_timeout(300)
        await pg.locator('.search input').fill('Zz Test')
        n0 = len([x for x in (await ledger(pg, None))['deliveries'] if x['customer'] == 'Zz Test Farm'])
        await pg.locator(('.lcard' if PHONE else 'tbody tr'), has_text='Zz Test Farm').first.get_by_role('button', name=re.compile('Edit')).click()
        await modal.get_by_role('button', name='Delete').click(); await pg.wait_for_timeout(200)
        assert len([x for x in (await ledger(pg, None))['deliveries'] if x['customer'] == 'Zz Test Farm']) == n0 - 1
        await pg.locator('.toast').get_by_role('button', name='Undo').click(); await pg.wait_for_timeout(200)
        assert len([x for x in (await ledger(pg, None))['deliveries'] if x['customer'] == 'Zz Test Farm']) == n0; ok('delete delivery + undo')

        # 10 — Frozen first column (item 1) on desktop: scroll the inventory table sideways
        if not PHONE:
            await pg.set_viewport_size({'width': 900, 'height': 800})
            for page, sel in [('inventory', '.table-wrap'), ('orders', '.table-wrap'), ('customers', '.table-wrap')]:
                await pg.goto(URL + '#/' + page); await pg.wait_for_timeout(300)
                wrap = pg.locator(sel).first
                first = wrap.locator('tbody tr td').first
                x0 = (await first.bounding_box())['x']
                await wrap.evaluate('el => el.scrollLeft = 400'); await pg.wait_for_timeout(100)
                sl = await wrap.evaluate('el => el.scrollLeft')
                x1 = (await first.bounding_box())['x']
                assert sl > 0 and abs(x1 - x0) < 1, (page, sl, x0, x1)
            ok('first column stays frozen while scrolling (inventory, orders, customers)')

        print('\nJS errors:', errs or 'none')
        await b.close()

asyncio.run(run())
print(f'\n{len(results)} checks passed')
