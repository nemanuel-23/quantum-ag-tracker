# Loads every screen at desktop and phone size against the real (Nov 3) data and
# reports any JavaScript errors. Screenshots go to /tmp/shots for visual review.
import json, os, asyncio
from playwright.async_api import async_playwright

DATA = json.load(open('fixtures/data.json'))
URL = 'http://127.0.0.1:8080/index.local.html'
PAGES = ['dashboard', 'orders', 'deliveries', 'inventory', 'customers', 'settings', 'customer/Brian%20Vech']

async def run():
    os.makedirs('/tmp/shots', exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        errors = []
        for label, vp in [('desk', {'width': 1366, 'height': 860}), ('phone', {'width': 390, 'height': 844})]:
            ctx = await b.new_context(viewport=vp, is_mobile=(label == 'phone'), has_touch=(label == 'phone'))
            await ctx.add_init_script("if(!localStorage.getItem('qat_data_v7')) localStorage.setItem('quantumag_data', " + json.dumps(json.dumps(DATA)) + ")")
            pg = await ctx.new_page()
            pg.on('pageerror', lambda e, l=label: errors.append(f'{l} PAGEERROR {e}'))
            pg.on('console', lambda m, l=label: m.type == 'error' and errors.append(f'{l} console {m.text}'))
            for page in PAGES:
                await pg.goto(URL + '#/' + page)
                await pg.wait_for_timeout(400)
                name = page.replace('/', '_').replace('%20', '_')
                await pg.screenshot(path=f'/tmp/shots/{label}-{name}.png')
            await ctx.close()
        await b.close()
        print('\n'.join(errors) or 'no errors')

asyncio.run(run())
