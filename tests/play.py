import asyncio, json, random, sys
from playwright.async_api import async_playwright
SEED=int(sys.argv[1]) if len(sys.argv)>1 else 1
COLOR=sys.argv[2] if len(sys.argv)>2 else 'w'
async def main():
    random.seed(SEED)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1500,'height':940})
        errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await pg.add_init_script(f"""localStorage.setItem('maids-challenge-settings-v1', JSON.stringify({{thinkTime:0.3, textSpeed:0, music:false, sfx:true, playerColor:'{COLOR}', reactionDelay:150}}));""")
        await pg.goto('http://localhost:8765/')
        await pg.evaluate("""() => { window.__states=[]; window.__lines=[];
          new MutationObserver(()=>{const s=document.querySelector('#actor').dataset.state; if(window.__states.at(-1)!==s) window.__states.push(s)}).observe(document.querySelector('#actor'),{attributes:true});
          new MutationObserver(()=>{const t=document.querySelector('#dialogue-text').textContent; if(t && window.__lines.at(-1)!==t) window.__lines.push(t)}).observe(document.querySelector('#dialogue-text'),{childList:true,characterData:true,subtree:true});
          window.__cls=[]; window.__game.on('classify', c=>window.__cls.push(c.quality)); }""")
        await pg.click('#btn-begin')
        await pg.wait_for_function("window.__game.status==='playing' && !document.querySelector('#btn-new').disabled", timeout=20000)
        plies=0; promos=0
        for i in range(400):
            st = await pg.evaluate("[window.__game.status, window.__game.isPlayerTurn]")
            if st[0]!='playing': break
            if not st[1]:
                await pg.wait_for_timeout(100); continue
            mv = await pg.evaluate("""() => { const ms = window.__game.chess.moves({verbose:true});
                const caps = ms.filter(m=>m.captured || m.promotion || m.san.includes('+'));
                const pool = (Math.random()<0.6 && caps.length)? caps: ms; return pool[Math.floor(Math.random()*pool.length)]; }""")
            await pg.click(f'.sq[data-sq="{mv["from"]}"]')
            await pg.click(f'.sq[data-sq="{mv["to"]}"]')
            if mv.get('promotion'):
                await pg.wait_for_selector('.promo-btn', timeout=3000)
                await pg.click('.promo-btn >> nth=%d' % random.randint(0,3)); promos+=1
            plies+=1
            await pg.wait_for_timeout(60)
        await pg.wait_for_timeout(2600)
        res = await pg.evaluate("({result: window.__game.result, plies: window.__game.chess.history().length, pgn: window.__game.chess.pgn(), states: window.__states, lines: window.__lines, cls: window.__cls, modal: !!document.querySelector('.modal-result'), status: document.querySelector('#status-pill').textContent})")
        await pg.screenshot(path=f'./end-{SEED}.png')
        print(json.dumps({k:res[k] for k in ['result','plies','modal','status']}))
        print('player moves', plies, 'promos', promos)
        print('states:', sorted(set(res['states'])))
        print('classify:', {q:res['cls'].count(q) for q in set(res['cls'])})
        print('lines:', res['lines'][:40])
        print('errors:', errs[:10])
        await b.close()
asyncio.run(main())
