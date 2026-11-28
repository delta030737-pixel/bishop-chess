// DEVELOPMENT ONLY — relationship testing panel.
// Loaded only with ?dev in the URL on localhost, and removed from release builds by
// tools/build_release.py. Never ship this file to players.

export function install({ game, rel, events, character, applyStage, playPendingEvents, strings, UI }) {
  const panel = document.createElement('div');
  panel.id = 'dev-panel';
  panel.innerHTML = `
    <div class="dev-title">DEV · Relationship <button data-a="min">–</button></div>
    <div class="dev-body">
      <div class="dev-row">Affection <input type="number" min="0" max="1000" step="10" data-k="aff"> <button data-a="set">Set</button></div>
      <div class="dev-row">Stage ${[1, 2, 3, 4, 5].map(s => `<button data-stage="${s}">${s}</button>`).join('')}</div>
      <div class="dev-row"><label><input type="checkbox" data-k="seen" checked> mark lower events seen</label></div>
      <div class="dev-row">Event ${[2, 3, 4, 5].map(s => `<button data-event="${s}">${s}</button>`).join('')} <button data-a="pending">Pending</button></div>
      <div class="dev-row">Simulate <button data-sim="win">Win</button><button data-sim="win-b">Win+brill</button><button data-sim="win-c">Win+comeback</button><button data-sim="loss">Loss</button><button data-sim="draw">Draw</button><button data-sim="short">Short loss</button></div>
      <div class="dev-row">Say <select data-k="key"></select> <button data-a="say">Say</button></div>
      <div class="dev-row"><button data-a="dump">Dump save</button><button data-a="reset">Reset relationship</button></div>
      <pre class="dev-out"></pre>
    </div>`;
  document.body.appendChild(panel);
  const $ = (s) => panel.querySelector(s);
  const out = (o) => { $('.dev-out').textContent = typeof o === 'string' ? o : JSON.stringify(o, null, 1); };
  const sync = () => { $('[data-k=aff]').value = rel.affection; applyStage(); };
  $('[data-k=key]').innerHTML = Object.keys(strings.lines).map(k => `<option>${k}</option>`).join('');
  sync();

  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'min') { panel.classList.toggle('min'); return; }
    if (b.dataset.a === 'set') { rel.devSetAffection(+$('[data-k=aff]').value); sync(); out(`affection=${rel.affection} stage=${rel.stage} pending=${rel.pendingEvents()}`); }
    if (b.dataset.stage) {
      const s = +b.dataset.stage;
      rel.devSetAffection([0, 0, 100, 300, 550, 800][s]);
      if ($('[data-k=seen]').checked) for (let i = 2; i <= s; i++) if (!rel.data.eventsSeen.includes(i)) { rel.data.eventsSeen.push(i); rel.addMilestone('stage-' + i, i); if (i === 5 && !rel.data.stats.weddingDate) { const t = new Date(); rel.data.stats.weddingDate = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; } }
      rel.save(); sync(); out(`stage ${rel.stage}, events seen ${rel.data.eventsSeen}`);
    }
    if (b.dataset.event) { await events.play(+b.dataset.event, { replay: true }); }
    if (b.dataset.a === 'pending') { await playPendingEvents(); sync(); out('pending played; seen=' + rel.data.eventsSeen); }
    if (b.dataset.sim) {
      const k = b.dataset.sim;
      const m = { id: 'dev-' + Date.now(), rewardable: true, odds: game.odds || 'none', undos: 0, playerMoves: k === 'short' ? 4 : 24, brilliant: k === 'win-b' ? 1 : 0, maxAiEval: k === 'win-c' ? 450 : 0, result: k.startsWith('win') ? 'win' : k === 'draw' ? 'draw' : 'loss' };
      const r = rel.recordMatch(m); sync(); out(r);
    }
    if (b.dataset.a === 'say') character.dialogue.say($('[data-k=key]').value, { priority: 2, vars: { piece: 'queen', days: 30, games: rel.stats.games, wins: rel.stats.wins } });
    if (b.dataset.a === 'dump') out(rel.data);
    if (b.dataset.a === 'reset') { if (confirm('Reset all relationship progress?')) { rel.devReset(); sync(); out('reset'); } }
  });
  window.__rel = rel; window.__events = events;
  console.info('[dev] relationship dev panel installed');
}
