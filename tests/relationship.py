import asyncio, json, re, subprocess, os
from playwright.async_api import async_playwright
BASE='http://localhost:8765/'
results=[]
def check(name, ok, detail=''):
    results.append((name,bool(ok))); print(('PASS ' if ok else 'FAIL ')+name, ('' if ok else detail) if len(str(detail))>200 else detail)
SET="""localStorage.setItem('maids-challenge-settings-v1', JSON.stringify({thinkTime:0.3, textSpeed:0, music:false, playerColor:'w', reactionDelay:150}));"""
async def begin(pg):
    await pg.click('#btn-begin')
    await pg.wait_for_function("window.__game.status==='playing' && !document.querySelector('#btn-new').disabled", timeout=30000)
async def ev(pg, js): return await pg.evaluate(js)
async def play_event(pg, shots=None):
    n=0
    while await pg.locator('.event-wrap').count() and n<80:
        if shots and n==6: await pg.screenshot(path=shots)
        if await pg.locator('.event-choice').count(): await pg.locator('.event-choice').first.click()
        else: await pg.mouse.click(640,300)
        await pg.wait_for_timeout(330); n+=1
    return n
async def rewardable_mate(pg, extra=''):
    await ev(pg, "window.__game.loadPosition('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1')"); await pg.wait_for_timeout(300)
    await ev(pg, "Object.assign(window.__game.match,{rewardable:true, playerMoves:12}); "+extra)
    await pg.click('.sq[data-sq="d1"]'); await pg.click('.sq[data-sq="d8"]')
    await pg.wait_for_selector('.modal-result', timeout=8000)

async def main():
    # --- static checks
    out=subprocess.run(['node','-e',"""import('../js/relationship.js').then(m=>{const t=[0,99,100,299,300,549,550,799,800,1000].map(v=>m.stageFor(v));console.log(JSON.stringify(t))})"""],capture_output=True,text=True).stdout.strip()
    check('thresholds 0/99/100/299/300/549/550/799/800/1000', out=='[1,1,2,2,3,3,4,4,5,5]', out)
    out=subprocess.run(['node','-e',"""import('../js/i18n/en.js').then(m=>{const L=m.default.lines;const bad=[];const rx=/\\b(darling|sweetheart|wife|husband|married|lovers?|my love|\\{term\\}|\\{spouse\\})\\b/i;for(const k in L)for(const s of [1,2,3])for(const l of (L[k][s]||[]))if(rx.test(l))bad.push(s+':'+k+':'+l);const rx2=/\\b(love)\\b/i;for(const k in L)for(const s of [1,2])for(const l of (L[k][s]||[]))if(rx2.test(l))bad.push(s+':'+k+':'+l);console.log(JSON.stringify(bad))})"""],capture_output=True,text=True).stdout.strip()
    check('no romantic/marital words in stage 1–3 lines (love only from stage 3)', out=='[]', out)
    out=subprocess.run(['node','-e',"""import('../js/relationship.js').then(m=>{const mem=new Map();const st={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};const r=new m.Relationship(st);const base={rewardable:true,odds:'none',undos:0,playerMoves:20,brilliant:0,maxAiEval:0};const o={win:r.computeReward({...base,result:'win'}).total,loss:r.computeReward({...base,result:'loss'}).total,draw:r.computeReward({...base,result:'draw'}).total,brill:r.computeReward({...base,result:'win',brilliant:1}).total,comeback:r.computeReward({...base,result:'win',maxAiEval:400}).total,both:r.computeReward({...base,result:'win',brilliant:2,maxAiEval:400}).total,undoWin:r.computeReward({...base,result:'win',undos:1,brilliant:1}).total,short:r.computeReward({...base,result:'loss',playerMoves:5}).total,long:r.computeReward({...base,result:'loss',playerMoves:45}).total,oddsQ:r.computeReward({...base,result:'win',odds:'q'}).total,practice:r.computeReward({...base,rewardable:false,result:'win'}).total};const a=r.recordMatch({...base,result:'win',id:'x1'});const b=r.recordMatch({...base,result:'win',id:'x1'});o.dup=[a.total,b.duplicate,r.affection];r.devSetAffection(990);r.recordMatch({...base,result:'win',id:'x2'});o.cap=r.affection;m.REWARD.winAtOdds.none=5000;r.devSetAffection(0);const sk=r.recordMatch({...base,result:'win',id:'x3'});o.noskip=[r.affection,sk.newStages];m.REWARD.winAtOdds.none=100;st.setItem('bishop-relationship','{bad json');const r2=new m.Relationship(st);o.corrupt=[r2.affection,[...mem.keys()].some(k=>k.startsWith('bishop-relationship-backup'))];st.setItem('bishop-relationship',JSON.stringify({points:250,eventsSeen:[2,3,9,'x']}));const r3=new m.Relationship(st);o.migrate=[r3.affection,r3.stage,r3.data.eventsSeen];console.log(JSON.stringify(o))})"""],capture_output=True,text=True).stdout.strip()
    o=json.loads(out)
    check('reward values: win 100, loss 5, draw 10', (o['win'],o['loss'],o['draw'])==(100,5,10), o)
    check('brilliant +5, comeback +5, both +10', (o['brill'],o['comeback'],o['both'])==(105,105,110), o)
    check('win with take-backs: 95, bonuses voided', o['undoWin']==95, o)
    check('short loss (<10 moves) earns 0; long loss +5', o['short']==0 and o['long']==10, o)
    check('queen-odds win +100; practice position 0', o['oddsQ']==100 and o['practice']==0, o)
    check('same match cannot be rewarded twice', o['dup']==[100,True,100], o)
    check('affection capped at 1000', o['cap']==1000, o)
    check('one match never skips a stage (huge reward from 0 stops at 299)', o['noskip']==[299,[2]], o)
    check('corrupt save -> fresh start + backup kept', o['corrupt']==[0,True], o)
    check('outdated save migrated ({points:250} -> 250, stage 2, bad events dropped)', o['migrate']==[250,2,[2]], o)

    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1500,'height':940}); await ctx.add_init_script(SET)
        pg = await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await pg.goto(BASE+'?dev'); await pg.wait_for_timeout(800)
        check('dev panel only with ?dev on localhost', await pg.locator('#dev-panel').count()==1)
        check('fresh: Strangers, 0/1000', await ev(pg,"[document.querySelector('#rel-stage').textContent, document.querySelector('#aff-num').textContent].join('|')")=='Strangers|0 / 1000')
        await begin(pg)
        check('first-ever match uses first-meeting line', 'opponent today' in await ev(pg,"document.querySelector('#dialogue-text').textContent"), await ev(pg,"document.querySelector('#dialogue-text').textContent"))
        # quick resign (<10 moves) -> nothing
        await pg.click('#btn-resign'); await pg.click('.modal .btn-pink'); await pg.wait_for_selector('.modal-result', timeout=5000)
        txt=await ev(pg,"document.querySelector('.modal-result').innerText")
        check('resign before 10 moves: no affection', 'Too short' in txt and await ev(pg,'window.__rel.affection')==0, txt[:200])
        await pg.click('.modal-result .btn-pink')  # rematch
        await pg.wait_for_function("window.__game.status==='playing' && !document.querySelector('#btn-new').disabled", timeout=20000)
        # restart mid-game grants nothing
        await pg.click('.sq[data-sq="e2"]'); await pg.click('.sq[data-sq="e4"]'); await pg.wait_for_function("window.__game.isPlayerTurn",timeout=15000)
        await pg.click('#btn-restart'); await pg.click('.modal .btn-pink'); await pg.wait_for_timeout(800)
        check('restart never grants affection', await ev(pg,'window.__rel.affection')==0)
        await pg.wait_for_function("window.__game.status==='playing' && !document.querySelector('#btn-new').disabled", timeout=20000)
        # first real win: +100 -> Friends, its event plays from the result screen
        await rewardable_mate(pg)
        txt=await ev(pg,"document.querySelector('.modal-result').innerText")
        check('real win: +100 shown and saved', '+100' in txt and await ev(pg,'window.__rel.affection')==100, txt[:300])
        check('first win reaches Friends on the result', 'deepened' in txt and 'Friends' in txt, txt[:300])
        await pg.click('.modal-result .btn-pink')  # Continue
        await pg.wait_for_selector('.event-wrap.scene-evening', timeout=4000)
        n=await play_event(pg, '/home/claude/tests/event2.png')
        check('stage 2 event plays and completes', await ev(pg,'window.__rel.data.eventsSeen.join()')=='2', n)
        check('stage 2 card + face', await ev(pg,"document.querySelector('#rel-stage').textContent")=='Friends' and 'attentive' in await ev(pg,"document.querySelector('#rel-face').src"))
        # brilliant + comeback win: +110, no stage change (100 -> 210)
        await rewardable_mate(pg, "window.__game.match.maxAiEval=500; window.__game.match.brilliant=1;")
        check('brilliant + comeback win: +110', await ev(pg,'window.__rel.affection')==210, await ev(pg,'window.__rel.affection'))
        check('no stage-up between thresholds', await pg.locator('.modal-result .btn-pink', has_text='Continue').count()==0)
        await pg.click('.modal-result .btn-dark >> nth=0')
        # already-seen events never replay
        await ev(pg,"window.__rel.data.eventsSeen=[2,3,4,5]; window.__rel.devSetAffection(850)")
        await rewardable_mate(pg)
        check('seen events not offered again', await pg.locator('.modal-result .btn-pink', has_text='Continue').count()==0)
        await pg.click('.modal-result .btn-dark >> nth=0')
        # stages 3,4,5 events with screenshots
        for s,start,scene in [(3,295,'night'),(4,545,'balcony'),(5,795,'chapel')]:
            await ev(pg,f"window.__rel.devSetAffection({start})")
            await rewardable_mate(pg)
            await pg.click('.modal-result .btn-pink')
            await pg.wait_for_selector(f'.event-wrap.scene-{scene}', timeout=4000)
            if s==5: check('wedding has veil + crown + bride face', await pg.locator('.event-actor.bride .veil').count()==1 and await pg.locator('.event-actor .crown').count()==1)
            n=await play_event(pg, f'./event{s}.png')
            check(f'stage {s} event plays once and is recorded', await ev(pg,f'window.__rel.data.eventsSeen.includes({s})') and await ev(pg,'window.__rel.stage')==s, n)
            if s<5: await pg.click('.modal-result .btn-dark >> nth=0') if await pg.locator('.modal-result').count() else None
        check('stage 5: Married + wedding date set', await ev(pg,"document.querySelector('#rel-stage').textContent")=='Married' and await ev(pg,'!!window.__rel.stats.weddingDate'))
        # stage-aware dialogue + expressions
        lines={}
        for s in [1,2,3,4,5]:
            await ev(pg,f"window.__rel.devSetAffection({[0,0,100,300,550,800][s]}); window.__character.refreshStyle()")
            lines[s]=await ev(pg,"window.__character.dialogue.pick('brilliant').id")
        check('brilliant line comes from the current stage pool', all(f':{s}:' in lines[s] for s in lines), lines)
        faces={}
        for s in [1,3,5]:
            await ev(pg,f"window.__rel.devSetAffection({[0,0,100,300,550,800][s]})")
            await pg.wait_for_timeout(4200)
            await ev(pg,"window.__character._lastPoke=0; window.__character.anim.reset('IDLE'); window.__character.poke()")
            await pg.wait_for_timeout(150)
            faces[s]=await ev(pg,"[document.querySelector('#actor').dataset.state, document.querySelector('#actor').dataset.face, document.querySelector('#pose').src.split('/').pop()].join(',')")
        check('poke reaction differs by stage (annoyed / blush / loving)', 'annoyed' in faces[1] and 'blush' in faces[3] and 'cheek' in faces[5], faces)
        # persistence
        await ev(pg,"window.__rel.data.eventsSeen=[2,3,4]; window.__rel.devSetAffection(640)")
        await pg.reload(); await pg.wait_for_timeout(900)
        check('affection + events persist after reload', await ev(pg,'[window.__rel.affection, window.__rel.data.eventsSeen.join()].join("|")')=='640|2,3,4', await ev(pg,'[window.__rel.affection, window.__rel.data.eventsSeen.join()].join("|")'))
        check('title screen shows relationship', 'Lovers' in await ev(pg,"document.querySelector('#intro-rel').textContent"))
        await begin(pg)
        check('new match keeps affection', await ev(pg,'window.__rel.affection')==640)
        # queued multi-stage jump plays events in order
        await ev(pg,"window.__rel.devReset(); window.__rel.devSetAffection(900)")
        check('jump 0->900 queues events 2,3,4,5', await ev(pg,'window.__rel.pendingEvents().join()')=='2,3,4,5')
        await pg.click('#btn-new')
        for _ in range(2):
            await pg.wait_for_timeout(400)
            if await pg.locator('.modal .btn-pink').count(): await pg.locator('.modal .btn-pink').first.click()
        await pg.wait_for_selector('.event-wrap', timeout=6000)
        for _ in range(8):
            await play_event(pg)
            await pg.wait_for_timeout(500)
            if not await pg.locator('.event-wrap').count(): break
        check('queued events all played (2,3,4,5) before next match', await ev(pg,'window.__rel.data.eventsSeen.join()')=='2,3,4,5' and await ev(pg,'window.__rel.pendingEvents().length')==0)
        # journal
        await pg.wait_for_function("!document.querySelector('#btn-new').disabled", timeout=20000)
        await pg.click('#card-ai'); await pg.wait_for_selector('.modal-journal')
        check('memory book lists milestones with replay', await pg.locator('.mem-replay').count()==4)
        await pg.screenshot(path='./journal.png')
        await pg.keyboard.press('Escape')
        check('no page errors', not errs, errs[:4])
        await ctx.close()
        # without ?dev: no tools
        ctx = await b.new_context(viewport={'width':1500,'height':940}); pg=await ctx.new_page()
        await pg.goto(BASE); await pg.wait_for_timeout(800)
        check('no dev panel / __rel without ?dev', await pg.locator('#dev-panel').count()==0 and await ev(pg,'typeof window.__rel')=='undefined')
        await b.close()
    subprocess.run(['python3','../tools/build_release.py'],capture_output=True)
    check('release build strips dev-tools.js', os.path.exists('../dist/index.html') and not os.path.exists('../dist/js/dev-tools.js'))
    print(f"\n{sum(r[1] for r in results)}/{len(results)} passed")
asyncio.run(main())
