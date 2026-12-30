import assert from 'node:assert/strict';

const pages = await fetch('http://127.0.0.1:9224/json/list').then(response => response.json());
const page = pages.find(entry => entry.url.endsWith('/outputs/bolao.html'));
assert.ok(page, 'Página aberta no Edge');
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, { once:true }));
let id = 0;
const pending = new Map();
socket.onmessage = message => {
  const reply = JSON.parse(message.data);
  const callback = pending.get(reply.id);
  if (callback) {
    pending.delete(reply.id);
    callback(reply);
  }
};
async function command(method, params) {
  const token = ++id;
  const promise = new Promise(resolve => pending.set(token, resolve));
  socket.send(JSON.stringify({ id:token, method, params }));
  const reply = await promise;
  assert.ok(!reply.error, JSON.stringify(reply.error));
  return reply.result;
}
async function run(fn) {
  const result = await command('Runtime.evaluate', {
    expression:'(' + fn.toString() + ')()',
    awaitPromise:true,
    returnByValue:true
  });
  assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails));
  return result.result.value;
}

try {
  await run(async () => {
    function check(condition, detail) { if (!condition) throw new Error(detail); }
    const get = id => document.getElementById(id);
    const form = get('game-form');
    const startup = get('draw-message').textContent;
    check(startup.includes('3100'), 'Concurso inicial');
    localStorage.clear();
    get('add-game').click();
    form.requestSubmit();
    check(!get('form-error').hidden && get('game-dialog').open, 'Mínimo de seis dezenas');
    get('paste').value = '09 09 21 32 33 59';
    form.requestSubmit();
    check(get('form-error').textContent.includes('única'), 'Dezena repetida');
    function add(name, numbers) {
      if (!get('game-dialog').open) get('add-game').click();
      get('game-name').value = name;
      get('paste').value = numbers;
      form.requestSubmit();
      check(!get('game-dialog').open, 'Cadastro: ' + name);
    }
    add('Quadra', '09 13 21 32 01 02');
    add('Sena', '09 13 21 32 33 59');
    add('Quina', '09,13,21,32,33,03,20');
    check(get('game-count').textContent === '3', 'Total cadastrado');
    get('contest').value = '2955';
    get('contest').dispatchEvent(new Event('input'));
    get('contest-form').requestSubmit();
    for (let i = 0; get('lookup').disabled && i < 130; i++) await new Promise(resolve => setTimeout(resolve, 100));
    check(get('draw-message').textContent.includes('01/01/2026'), 'Consulta real: ' + get('draw-message').textContent);
    check([...document.querySelectorAll('.score')].map(score => score.textContent).join('|') ===
      '6 acertos · Sena|5 acertos · Quina|4 acertos · Quadra', 'Ranking por acertos');
    check(document.querySelectorAll('.hit').length === 15, 'Destaques do ranking');
    check(get('best-score').textContent === '6' && get('prize-count').textContent === '3', 'Indicadores');
    get('game-list').querySelector('[aria-label="Editar jogo 2"]').click();
    get('game-name').value = 'Jogo editado';
    form.requestSubmit();
    check(document.querySelector('.game-name').textContent.includes('Jogo editado'), 'Edição');
    window.confirm = () => true;
    get('game-list').querySelector('[aria-label="Excluir jogo 1"]').click();
    check(get('game-count').textContent === '2', 'Exclusão');
    get('contest').value = '3100';
    get('contest').dispatchEvent(new Event('input'));
    get('contest-form').requestSubmit();
    for (let i = 0; get('lookup').disabled && i < 130; i++) await new Promise(resolve => setTimeout(resolve, 100));
    check(get('draw-message').textContent.includes('ainda não disponibilizou') &&
      get('best-score').textContent === '—', 'Resultado pendente: ' + get('draw-message').textContent);
  });
  for (const width of [390, 1280]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height:900, deviceScaleFactor:1, mobile:false });
    assert.equal(await run(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  await command('Page.reload', {});
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(await run(() => document.getElementById('game-count').textContent), '2', 'Persistência após recarregar');
  await run(() => localStorage.clear());
  console.log('Edge: cadastro, validação, ranking 6/5/4, resultado pendente, edição, exclusão, persistência e larguras 390/1280 OK.');
} finally {
  socket.close();
}
