// Prova delle mappe generate dal server (senza avviarlo): oggetti dentro le stanze e non nei muri,
// ogni casella libera raggiungibile a piedi dall'ingresso, percorsi che non attraversano muri né tagliano gli angoli,
// vista bloccata dai muri. Uso: node test/mappe.test.mjs (con il repository rapporti-vincenzo accanto a questo).
import server from './server-moduli.mjs';
const { generaLuogo, griglia, percorso, vede, celleOggetto } = server;

const TIPI = ['taverna', 'dungeon', 'grotta', 'foresta', 'villaggio', 'citta', 'castello', 'porto', 'interno', 'strada'];
let prove = 0;
const errori = [];
const ok = (cond, msg) => { prove++; if (!cond) errori.push(msg); };

// ogni scena di ogni avventura pronta ha un luogo che si genera, un testo da leggere e nemici con i numeri a posto; i seguiti puntano a un'avventura che esiste
for (const [id, avv] of Object.entries(server.AVVENTURE)) {
  ok(!avv.seguito || server.AVVENTURE[avv.seguito], `${id}: seguito di un'avventura che non esiste`);
  ok(avv.scene.length >= 3 && avv.sinossi && avv.ricompensa && avv.segreti.length, `${id}: avventura incompleta`);
  for (const sc of avv.scene) {
    ok(['citta', 'villaggio', 'taverna', 'dungeon', 'foresta', 'grotta', 'castello', 'porto', 'aperto', 'interno'].includes(sc.tipo), `${id}/${sc.id}: tipo di luogo sconosciuto (${sc.tipo})`);
    const l = generaLuogo(sc.luogo, sc.tipo, 'prova:' + sc.id); ok(l.celle.length === l.h && l.ingresso, `${id}/${sc.id}: luogo non generato`);
    ok(sc.leggi?.length > 80 && sc.obiettivo && sc.png && sc.indizi, `${id}/${sc.id}: testi mancanti`);
    for (const n of sc.incontro || []) ok(n.nome && n.numero > 0 && n.pf > 0 && n.ca > 0, `${id}/${sc.id}: nemico con numeri sbagliati`);
  }
}
// il nome comanda sul tipo proposto dall'IA quando dice chiaramente cos'è il posto ("Cimitero di Boscocupo" non è una grotta né un bosco)
for (const [n, t, atteso] of [['Cimitero di Boscocupo', 'grotta', 'aperto'], ['Bosco dei Corvi', 'aperto', 'foresta'], ['Taverna del Drago', 'citta', 'taverna'], ['Lago Cieco', 'grotta', 'grotta'], ['Piazza di Pietrarossa', 'villaggio', 'villaggio'], ['Sala profonda della miniera', 'grotta', 'grotta'], ['Passo dei Corvi', undefined, 'aperto']])
  ok(server.tipoDaNome(n, t) === atteso, `tipo di "${n}" (proposto ${t}): ${server.tipoDaNome?.(n, t)} invece di ${atteso}`);
// anche i nomi che chiedono un disegno preciso (ponti, guadi): il disegno deve corrispondere al nome
const CASI = [...TIPI.map(t => ['Prova ' + t, t]), ['Viadotto Spezzato', 'aperto'], ['Ponte del Re', 'aperto'], ['Guado del Mulino', 'aperto']];
for (const [nomeL, tipo] of CASI) for (let seme = 1; seme <= 8; seme++) {
  const l = generaLuogo(nomeL, tipo, seme * 7919);
  if (/ponte|viadott|guado/i.test(nomeL)) { ok(l.celle.some(r => r.includes('~')) && l.edifici.some(e => /ponte|viadotto/i.test(e.nome)), `${nomeL}#${seme}: niente fiume o ponte`); ok(/spezzat/i.test(nomeL) === l.edifici.some(e => e.stato === 'distrutto'), `${nomeL}#${seme}: ponte rotto sbagliato`); }
  const nome = `${nomeL}#${seme}`, { blocco } = griglia(l), W = l.w, H = l.h;
  // oggetti: mai su muri, porte o acqua (la barca sì), mai due nella stessa casella
  const prese = new Set();
  for (const o of l.oggetti || []) for (const [x, y] of celleOggetto(o)) {
    const c = l.celle[y]?.[x];
    ok(c !== undefined, `${nome}: ${o.tipo} fuori mappa (${x},${y})`);
    ok(!'#wR+'.includes(c), `${nome}: ${o.tipo} su '${c}' (${x},${y})`);
    ok(o.tipo === 'barca' ? c === '~' : c !== '~', `${nome}: ${o.tipo} su acqua sbagliata (${x},${y})`);
    ok(!prese.has(x + ',' + y), `${nome}: due oggetti in (${x},${y})`); prese.add(x + ',' + y);
  }
  // tutte le caselle libere si raggiungono a piedi dall'ingresso
  const da = l.ingresso, raggiunte = new Set([da.y * W + da.x]), coda = [da.y * W + da.x];
  for (let q = 0; q < coda.length; q++) {
    const i = coda[q], x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, j = ny * W + nx; if (nx >= 0 && ny >= 0 && nx < W && ny < H && !blocco[j] && !raggiunte.has(j)) { raggiunte.add(j); coda.push(j); } }
  }
  let isolate = 0; for (let i = 0; i < W * H; i++) if (!blocco[i] && !raggiunte.has(i)) isolate++;
  ok(isolate === 0, `${nome}: ${isolate} caselle libere irraggiungibili`);
  // il percorso più lungo: ogni passo su casella libera, adiacente, e senza tagliare gli angoli dei muri
  const lontana = coda[coda.length - 1], meta = { x: lontana % W, y: (lontana / W) | 0 };
  const via = percorso(l, da, meta);
  ok((via && via.length > 0) || (meta.x === da.x && meta.y === da.y), `${nome}: nessun percorso verso (${meta.x},${meta.y})`);
  let p = da;
  for (const s of via || []) {
    const dx = s.x - p.x, dy = s.y - p.y;
    ok(Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && !blocco[s.y * W + s.x], `${nome}: passo non valido verso (${s.x},${s.y})`);
    if (dx && dy) ok(!blocco[p.y * W + s.x] && !blocco[s.y * W + p.x], `${nome}: angolo tagliato in (${s.x},${s.y})`);
    p = s;
  }
  // dentro un muro non si arriva
  const muro = l.celle.flatMap((r, y) => [...r].map((c, x) => c === '#' || c === 'R' ? { x, y } : null)).find(Boolean);
  if (muro) ok(percorso(l, da, muro) === null, `${nome}: percorso dentro un muro`);
}

// vista e giro intorno al muro su una stanza minima
const prova = { w: 7, h: 3, celle: ['.......', '...#...', '.......'], oggetti: [], edifici: [], tipo: 'dungeon' };
const { vista } = griglia(prova);
ok(!vede(prova, vista, 1, 1, 5, 1), 'la vista passa attraverso un muro');
ok(vede(prova, vista, 1, 0, 5, 0), 'la vista è bloccata senza muri');
ok(percorso(prova, { x: 1, y: 1 }, { x: 5, y: 1 })?.length === 4, 'il percorso non gira intorno al muro');

// ogni evento che il server sa applicare è nell'elenco dei tipi permessi al master (prova notturna del 02/12/2026: "fatto" mancava e il manuale insegnava 54 volte al master a non usarlo)
{
  const src = (await import('node:fs')).readFileSync(new URL('../../rapporti-vincenzo/src/tavolo.js', import.meta.url), 'utf8'), corpo = src.slice(src.indexOf('async applicaEvento('));
  for (const [, tipo] of corpo.slice(0, corpo.search(/\n  async (?!applicaEvento)\w+\(/)).matchAll(/case '([a-z_]+)'/g)) ok(server.TIPI_EVENTO.includes(tipo), `evento "${tipo}" applicato dal server ma non permesso al master`);
  ok(server.lezioneSbagliata?.('Usa solo i tipi di evento dell\'elenco: "fatto" non esiste.') && server.lezioneSbagliata('Usa solo i tipi di evento dell\'elenco: " png_ricordo" non esiste.'), 'il manuale continua a dire al master che "fatto" non esiste');
  ok(!server.lezioneSbagliata?.('Usa solo i tipi di evento dell\'elenco: "inventato" non esiste.'), 'la lezione su un tipo davvero sconosciuto deve restare');
}

console.log(`${prove} controlli, ${errori.length} errori`);
if (errori.length) { console.log(errori.slice(0, 30).join('\n')); process.exit(1); }
