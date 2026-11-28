import asyncio, json
from playwright.async_api import async_playwright
results=[]
def check(name, ok, detail=''):
    results.append((name, bool(ok), detail)); print(('PASS ' if ok else 'FAIL ')+name, detail)
async def setup(pg, color='w', think=0.3):
    await pg.add_init_script(f"""localStorage.setItem('maids-challenge-settings-v1', JSON.stringify({{thinkTime:{think}, textSpeed:0, music:false, playerColor:'{color}', reactionDelay:150, openingVariety:true}}));""")
    await pg.goto('http://localhost:8765/')
    await pg.click('#btn-begin')
    await pg.wait_for_function("window.__game.status==='playing' && !document.querySelector('#btn-new').disabled", timeout=20000)
async def click(pg, a, b):
    await pg.click(f'.sq[data-sq="{a}"]'); await pg.click(f'.sq[data-sq="{b}"]')
async def load(pg, fen):
    await pg.evaluate(f"window.__game.loadPosition('{fen}')"); await pg.wait_for_timeout(250)
async def piece(pg, sq):
    return await pg.evaluate(f"(()=>{{const p=window.__game.chess.get('{sq}'); return p? p.color+p.type: null}})()")
async def img(pg, sq):
    return await pg.evaluate(f"(()=>{{const i=[...document.querySelectorAll('.piece')].find(e=>e.dataset.sq==='{sq}'); return i? i.dataset.code: null}})()")
async def wait_ai(pg, t=15000):
    await pg.wait_for_function("window.__game.status!=='playing' || window.__game.isPlayerTurn", timeout=t)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1500,'height':940})
        pg = await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await setup(pg)
        # illegal move feedback
        await click(pg,'e2','e5'); await pg.wait_for_timeout(100)
        t = await pg.evaluate("document.querySelector('#board-toast').textContent")
        check('illegal move rejected', await piece(pg,'e2')=='wp' and t=='Illegal move', t)
        # castling
        await load(pg,'r3k2r/pppq1ppp/2n1bn2/4p3/4P3/2N1BN2/PPPQ1PPP/R3K2R w KQkq - 0 1')
        await click(pg,'e1','g1'); await pg.wait_for_timeout(400)
        check('castling king-side', await piece(pg,'g1')=='wk' and await piece(pg,'f1')=='wr' and await img(pg,'f1')=='wR')
        await wait_ai(pg)
        # queen-side via drag & drop
        await load(pg,'r3k2r/pppq1ppp/2n1bn2/4p3/4P3/2N1BN2/PPPQ1PPP/R3K2R w KQkq - 0 1')
        s1 = await pg.locator('.sq[data-sq="e1"]').bounding_box(); s2 = await pg.locator('.sq[data-sq="c1"]').bounding_box()
        await pg.mouse.move(s1['x']+36, s1['y']+36); await pg.mouse.down(); await pg.mouse.move(s1['x']-20, s1['y']+30, steps=6); await pg.mouse.move(s2['x']+36, s2['y']+36, steps=8); await pg.mouse.up()
        await pg.wait_for_timeout(400)
        check('castling queen-side (drag & drop)', await piece(pg,'c1')=='wk' and await piece(pg,'d1')=='wr')
        await wait_ai(pg)
        # en passant
        await load(pg,'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3')
        await click(pg,'e5','d6'); await pg.wait_for_timeout(400)
        check('en passant', await piece(pg,'d6')=='wp' and await piece(pg,'d5') is None and await img(pg,'d5') is None)
        await wait_ai(pg)
        # promotion (choose knight = 4th button)
        await load(pg,'8/P5pk/8/8/8/8/5PK1/8 w - - 0 1')
        await click(pg,'a7','a8'); await pg.wait_for_selector('.promo-btn')
        await pg.click('.promo-btn >> nth=3'); await pg.wait_for_timeout(400)
        check('promotion to knight via picker', await piece(pg,'a8')=='wn' and await img(pg,'a8')=='wN', str(await pg.evaluate('window.__game.chess.history()')))
        await wait_ai(pg)
        # promotion cancelled
        await load(pg,'8/P5pk/8/8/8/8/5PK1/8 w - - 0 1')
        await click(pg,'a7','a8'); await pg.wait_for_selector('.promo-btn'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
        check('promotion cancel keeps pawn', await piece(pg,'a7')=='wp' and await pg.evaluate("window.__game.isPlayerTurn"))
        # checkmate by player
        await load(pg,'6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1')
        await click(pg,'d1','d8'); await pg.wait_for_timeout(3200)
        r = await pg.evaluate("window.__game.result")
        st = await pg.evaluate("document.querySelector('#actor').dataset.state")
        check('player checkmate detected', r and r['reason']=='checkmate' and r['playerWon'], f'{r} state={st}')
        check('result screen shown', await pg.locator('.modal-result').count()==1)
        await pg.wait_for_timeout(2400)
        st = await pg.evaluate("document.querySelector('#actor').dataset.state")
        check('defeat animation reaches sulk', st=='DEFEAT', st)
        await pg.screenshot(path='./player-wins.png')
        await pg.click('.modal-result .btn-dark >> nth=0')  # review board
        # stalemate
        await load(pg,'7k/8/6K1/8/8/8/8/5Q2 w - - 0 1')
        await click(pg,'f1','f7'); await pg.wait_for_timeout(800)
        r = await pg.evaluate("window.__game.result"); check('stalemate', r and r['reason']=='stalemate', str(r))
        await pg.wait_for_timeout(2000); await pg.keyboard.press('Escape')
        # insufficient material
        await load(pg,'4k3/8/8/8/8/8/1n6/KB6 w - - 0 1')
        await click(pg,'a1','b2'); await pg.wait_for_timeout(800)
        r = await pg.evaluate("window.__game.result"); check('insufficient material', r and r['reason']=='insufficient material', str(r))
        await pg.wait_for_timeout(2000); await pg.keyboard.press('Escape')
        # fifty-move rule
        await load(pg,'4k3/8/8/8/8/8/8/R3K3 w - - 99 60')
        await click(pg,'a1','a2'); await pg.wait_for_timeout(800)
        r = await pg.evaluate("window.__game.result"); check('fifty-move rule', r and r['reason']=='fifty-move rule', str(r))
        await pg.wait_for_timeout(2000); await pg.keyboard.press('Escape')
        # threefold repetition: knights shuffle
        await load(pg,'4k3/8/8/8/8/8/8/4K1N1 w - - 0 1')
        # engine replies vary; we only verify the rule fires when repetition happens via chess.js on same instance
        rep = await pg.evaluate("""(()=>{ const {Chess}= window.__game.chess.constructor ? {Chess: window.__game.chess.constructor} : {};
            const c = new Chess('4k3/8/8/8/8/8/8/4K1N1 w - - 0 1'); for (const m of ['Nf3','Ke7','Ng1','Ke8','Nf3','Ke7','Ng1','Ke8']) c.move(m); return c.isThreefoldRepetition(); })()""")
        check('threefold repetition rule (chess.js)', rep)
        # check highlight
        await load(pg,'4k3/8/8/8/8/8/8/R3K3 w - - 0 1')
        await click(pg,'a1','a8'); await pg.wait_for_timeout(500)
        check('check highlight on king', await pg.locator('.sq.check').count()==1)
        await wait_ai(pg)
        # undo
        await load(pg,'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
        await click(pg,'e2','e4'); await wait_ai(pg); await click(pg,'d2','d4'); await wait_ai(pg)
        h1 = await pg.evaluate("window.__game.chess.history().length")
        await pg.click('#btn-undo'); await pg.wait_for_timeout(400)
        h2 = await pg.evaluate("window.__game.chess.history().length")
        check('undo removes player move + reply', h1==4 and h2==2, f'{h1}->{h2}')
        # undo during AI thinking + restart during thinking
        await pg.evaluate("localStorage.setItem('x','1')")
        await pg.evaluate("window.__game.settings.set('thinkTime', 4)")
        await click(pg,'g1','f3'); await pg.wait_for_timeout(900)
        thinking = await pg.evaluate("window.__game.aiThinking")
        await pg.click('#btn-undo'); await pg.wait_for_timeout(5000)
        h3 = await pg.evaluate("window.__game.chess.history().length")
        check('undo while AI thinking cancels search', thinking and h3==2 and await pg.evaluate("window.__game.isPlayerTurn"), f'h={h3}')
        await click(pg,'g1','f3'); await pg.wait_for_timeout(900)
        await pg.click('#btn-restart'); await pg.click('.modal .btn-pink'); await pg.wait_for_timeout(5500)
        h4 = await pg.evaluate("window.__game.chess.history().length")
        check('restart during AI thinking: no stale AI move', h4==0 and await pg.evaluate("window.__game.status")=='playing', f'h={h4}')
        await pg.evaluate("window.__game.settings.set('thinkTime', 0.3)")
        await click(pg,'e2','e4'); await wait_ai(pg)
        check('engine still responds after cancel', await pg.evaluate("window.__game.chess.history().length")==2)
        # input during AI turn is blocked
        await pg.evaluate("window.__game.settings.set('thinkTime', 2)")
        await click(pg,'d2','d4'); await pg.wait_for_timeout(300)
        await click(pg,'c2','c4'); await pg.wait_for_timeout(100)
        check('player cannot move on AI turn', await piece(pg,'c2')=='wp')
        await wait_ai(pg)
        # resign
        await pg.click('#btn-resign'); await pg.click('.modal .btn-pink'); await pg.wait_for_timeout(500)
        r = await pg.evaluate("window.__game.result"); check('resign', r and r['reason']=='resignation' and r['aiWon'])
        hl = await pg.evaluate("window.__game.chess.history().length"); await pg.wait_for_timeout(3000)
        check('AI never moves after game end', await pg.evaluate("window.__game.chess.history().length")==hl)
        check('no page errors', not errs, str(errs[:3]))
        await ctx.close()
        # player as black: AI opens
        ctx = await b.new_context(viewport={'width':1500,'height':940}); pg = await ctx.new_page()
        await setup(pg, 'b')
        await pg.wait_for_function("window.__game.chess.history().length===1", timeout=15000)
        o = await pg.evaluate("document.querySelector('.sq').dataset.sq")
        check('player black: AI opens, board flipped', o=='h1', o)
        await ctx.close(); await b.close()
    print(f"\n{sum(r[1] for r in results)}/{len(results)} passed")
asyncio.run(main())
