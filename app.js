// Finanzas del Hogar — app web instalable (PWA)
// Datos compartidos vía Firebase (Auth + Firestore) o modo prueba local.
const VERSION = '1.0.0';
const CFG = window.APP_CONFIG || {};
const PERSONAS = (CFG.personas && CFG.personas.length) ? CFG.personas : ['Juan', 'Melissa'];
const TITULARES = [...PERSONAS, 'Ambos'];
const DIAS_ALERTA = Number(CFG.diasAlerta) || 7;
const COLS = ['cuentas', 'tarjetas', 'creditos', 'recurrentes', 'movimientos', 'ajustes'];

const CATS_G = ['Alimentación y supermercado', 'Servicios básicos (luz, agua)', 'Teléfono e internet', 'Vivienda / terreno', 'Transporte y combustible', 'Vehículo', 'Hijo / bebé', 'Salud y farmacia', 'Educación', 'Seguros / IESS', 'Ropa y calzado', 'Restaurantes y salidas', 'Suscripciones y entretenimiento', 'Hogar y electrodomésticos', 'Familia / apoyos', 'Otros gastos'];
const CATS_I = ['Sueldo', 'Honorarios / proyectos', 'Bonos y extras', 'Reembolsos', 'Préstamo recibido', 'Otros ingresos'];
const TIPOS = {
  gasto: { label: 'Gasto', icon: '↘', cls: 'neg' },
  ingreso: { label: 'Ingreso', icon: '↗', cls: 'pos' },
  consumo: { label: 'Consumo tarjeta', icon: '💳', cls: 'neg' },
  pagoTarjeta: { label: 'Pago tarjeta', icon: '✓', cls: 'neu' },
  pagoCredito: { label: 'Pago crédito', icon: '🏦', cls: 'neu' },
  transferencia: { label: 'Transferencia', icon: '⇄', cls: 'neu' },
};
const TIPOS_CUENTA = ['Ahorros', 'Corriente', 'Efectivo', 'Póliza / inversión', 'Otra'];
const TIPOS_CREDITO = ['Banco / cooperativa', 'Persona / familiar', 'Compra a plazos / plan', 'Otro'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// ---------------- utilidades ----------------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { if (v === null || v === undefined || v === '') return 0; const n = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const money = n => { n = r2(num(n)); return (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { if (!s) return null; const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const daysBetween = (a, b) => Math.round((b - a) / 86400000);
const lastDay = (y, m) => new Date(y, m + 1, 0).getDate();
const dateIn = (y, m, day) => { const b = new Date(y, m, 1); return new Date(b.getFullYear(), b.getMonth(), Math.min(Math.max(1, day), lastDay(b.getFullYear(), b.getMonth()))); };
const periodo = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const fcorta = d => `${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)}`;
const fmes = p => { const [y, m] = p.split('-').map(Number); return `${MESES[m - 1]} ${y}`; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const sum = (arr, f) => arr.reduce((a, x) => a + num(f(x)), 0);
const activos = arr => arr.filter(x => !x.archivada);
const byName = (a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');

// ---------------- almacenamiento ----------------
class LocalStore {
  constructor() { this.key = 'fh_local_v1'; this.subs = {}; try { this.data = JSON.parse(localStorage.getItem(this.key)) || {}; } catch { this.data = {}; } }
  _save() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch { toast('No se pudo guardar en este dispositivo'); } }
  _list(col) { return Object.entries(this.data[col] || {}).map(([id, v]) => ({ ...v, id })); }
  _emit(col) { (this.subs[col] || []).forEach(cb => cb(this._list(col))); }
  subscribe(col, cb) { (this.subs[col] ||= []).push(cb); cb(this._list(col)); return () => { }; }
  async add(col, o) { const id = uid(); (this.data[col] ||= {})[id] = clean(o); this._save(); this._emit(col); return id; }
  async set(col, id, o) { (this.data[col] ||= {})[id] = clean(o); this._save(); this._emit(col); }
  async update(col, id, p) { const cur = (this.data[col] ||= {})[id] || {}; this.data[col][id] = clean({ ...cur, ...p }); this._save(); this._emit(col); }
  async remove(col, id) { if (this.data[col]) delete this.data[col][id]; this._save(); this._emit(col); }
}
class FireStore {
  constructor(db, hogar, fs) { this.db = db; this.hogar = hogar; this.fs = fs; }
  ref(col) { return this.fs.collection(this.db, 'hogares', this.hogar, col); }
  subscribe(col, cb, onErr) { return this.fs.onSnapshot(this.ref(col), snap => cb(snap.docs.map(d => ({ ...d.data(), id: d.id }))), onErr); }
  _w(p) { p.catch(e => { console.error(e); toast('Error al sincronizar: ' + (e.code || e.message)); }); }
  async add(col, o) { const r = this.fs.doc(this.ref(col)); this._w(this.fs.setDoc(r, clean(o))); return r.id; }
  async set(col, id, o) { this._w(this.fs.setDoc(this.fs.doc(this.ref(col), id), clean(o))); }
  async update(col, id, p) { this._w(this.fs.setDoc(this.fs.doc(this.ref(col), id), clean(p), { merge: true })); }
  async remove(col, id) { this._w(this.fs.deleteDoc(this.fs.doc(this.ref(col), id))); }
}
function clean(o) { const r = {}; for (const [k, v] of Object.entries(o || {})) { if (v !== undefined && k !== 'id') r[k] = v; } return r; }

// ---------------- estado ----------------
const S = {
  data: Object.fromEntries(COLS.map(c => [c, []])), loaded: new Set(),
  user: null, persona: null, view: 'inicio', mes: periodo(new Date()),
  fPersona: 'Todos', fTipo: 'todos', pagosTab: 'creditos', modo: 'local', unsub: [],
};
let store = null, _calc = null, _rq = false;
const who = () => S.user?.email || S.persona || '';
const defPersona = () => PERSONAS.includes(S.persona) ? S.persona : PERSONAS[0];
const ajustes = () => S.data.ajustes.find(a => a.id === 'general') || {};
const catsG = () => (ajustes().categoriasGasto?.length ? ajustes().categoriasGasto : CATS_G);
const catsI = () => (ajustes().categoriasIngreso?.length ? ajustes().categoriasIngreso : CATS_I);

// ---------------- arranque ----------------
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
let FBX = null;
async function boot() {
  registerSW();
  document.addEventListener('click', onClick);
  if (CFG.firebase && CFG.firebase.apiKey) {
    S.modo = 'firebase';
    try {
      const [appM, authM, fsM] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]);
      const app = appM.initializeApp(CFG.firebase);
      const auth = authM.getAuth(app);
      let db;
      try { db = fsM.initializeFirestore(app, { localCache: fsM.persistentLocalCache({ tabManager: fsM.persistentMultipleTabManager() }), ignoreUndefinedProperties: true }); }
      catch { db = fsM.getFirestore(app); }
      FBX = { authM, fsM, auth, db };
      authM.onAuthStateChanged(auth, user => {
        if (!user) { stopApp(); showLogin(); return; }
        const email = (user.email || '').toLowerCase();
        const map = Object.fromEntries(Object.entries(CFG.usuarios || {}).map(([k, v]) => [k.toLowerCase(), v]));
        if (Object.keys(map).length && !map[email]) { authM.signOut(auth); showLogin('Este correo no está autorizado en esta app.'); return; }
        S.user = user; S.persona = map[email] || email.split('@')[0];
        store = new FireStore(db, CFG.hogarId || 'mi-hogar', fsM);
        startApp();
      });
    } catch (e) {
      console.error(e);
      $('#app').innerHTML = `<div class="login"><h1>Sin conexión</h1><p>No se pudo cargar el sistema de acceso. Revisa tu internet y vuelve a abrir la app.</p><button class="btn pri block" onclick="location.reload()">Reintentar</button></div>`;
    }
  } else {
    S.modo = 'local';
    store = new LocalStore();
    S.persona = localStorage.getItem('fh_persona');
    if (!S.persona) return showPersonaPicker();
    startApp();
  }
}
function showPersonaPicker() {
  $('#app').innerHTML = `<div class="login"><img class="logo" src="icons/icon-192.png" alt=""><h1>Finanzas del Hogar</h1>
  <p>Modo prueba: los datos quedan solo en este teléfono.<br>¿Quién eres?</p>
  ${PERSONAS.map(p => `<button class="btn pri block" data-act="pickPersona" data-v="${esc(p)}">${esc(p)}</button>`).join('')}</div>`;
}
function showLogin(msg = '') {
  $('#app').innerHTML = `<div class="login"><img class="logo" src="icons/icon-192.png" alt=""><h1>Finanzas del Hogar</h1><p>Ingresa con tu correo autorizado</p>
  <form id="loginF"><div class="field"><label>Correo</label><input name="email" type="email" autocomplete="username" autocapitalize="off" required></div>
  <div class="field"><label>Contraseña</label><input name="pass" type="password" autocomplete="current-password" required></div>
  <div class="err" id="lerr">${esc(msg)}</div><button class="btn pri block" type="submit">Ingresar</button>
  <button class="btn block" type="button" id="forgot">Olvidé mi contraseña</button></form></div>`;
  $('#loginF').onsubmit = async e => {
    e.preventDefault(); const f = e.target; $('#lerr').textContent = 'Ingresando…';
    try { await FBX.authM.setPersistence(FBX.auth, FBX.authM.browserLocalPersistence); await FBX.authM.signInWithEmailAndPassword(FBX.auth, f.email.value.trim(), f.pass.value); }
    catch (err) { $('#lerr').textContent = /invalid|wrong|not-found|credential/.test(err.code || '') ? 'Correo o contraseña incorrectos' : 'No se pudo ingresar: ' + (err.code || err.message); }
  };
  $('#forgot').onclick = async () => {
    const em = $('#loginF').email.value.trim(); if (!em) { $('#lerr').textContent = 'Escribe tu correo primero'; return; }
    try { await FBX.authM.sendPasswordResetEmail(FBX.auth, em); $('#lerr').textContent = 'Te enviamos un correo para cambiar la contraseña'; } catch (err) { $('#lerr').textContent = 'Error: ' + (err.code || err.message); }
  };
}
function startApp() {
  stopApp();
  S.loaded = new Set();
  for (const c of COLS) {
    const u = store.subscribe(c, list => { S.data[c] = list; S.loaded.add(c); _calc = null; scheduleRender(); }, err => {
      console.error(err);
      $('#app').innerHTML = `<div class="login"><h1>Sin permiso</h1><p>Tu cuenta no tiene acceso a los datos. Revisa que tu correo esté en las reglas de Firestore y en config.js.</p><p class="small">${esc(err.code || err.message)}</p><button class="btn block" data-act="logout">Cerrar sesión</button></div>`;
    });
    S.unsub.push(u);
  }
  setTimeout(() => { if (S.loaded.size < COLS.length) { COLS.forEach(c => S.loaded.add(c)); scheduleRender(); } }, 8000);
  scheduleRender();
}
function stopApp() { S.unsub.forEach(u => { try { typeof u === 'function' && u(); } catch { } }); S.unsub = []; }
function scheduleRender() { if (_rq) return; _rq = true; requestAnimationFrame(() => { _rq = false; render(); }); }

// ---------------- cálculos ----------------
function calc() {
  if (_calc) return _calc;
  const D = S.data, C = { cuenta: {}, tarjeta: {}, credito: {}, cuotas: {}, consumos: {}, pagosT: {}, pagosC: {}, movRec: {} };
  D.cuentas.forEach(c => C.cuenta[c.id] = num(c.saldoInicial));
  D.tarjetas.forEach(t => { C.tarjeta[t.id] = num(t.saldoInicial); C.consumos[t.id] = []; C.pagosT[t.id] = []; });
  D.creditos.forEach(c => { C.credito[c.id] = num(c.saldoInicial); C.cuotas[c.id] = num(c.cuotasPagadasInicial); C.pagosC[c.id] = []; });
  const add = (map, id, v) => { if (id && id in map) map[id] += v; };
  for (const m of D.movimientos) {
    const a = num(m.monto);
    switch (m.tipo) {
      case 'ingreso': add(C.cuenta, m.cuentaId, a); break;
      case 'gasto': add(C.cuenta, m.cuentaId, -a); break;
      case 'consumo': { const [n, p] = cuotasDe(m); add(C.tarjeta, m.tarjetaId, a * (n - p) / n); C.consumos[m.tarjetaId]?.push(m); break; }
      case 'pagoTarjeta': add(C.cuenta, m.cuentaId, -a); add(C.tarjeta, m.tarjetaId, -a); C.pagosT[m.tarjetaId]?.push(m); break;
      case 'pagoCredito': add(C.cuenta, m.cuentaId, -a); add(C.credito, m.creditoId, -(m.capital !== undefined && m.capital !== '' && m.capital !== null ? num(m.capital) : a)); add(C.cuotas, m.creditoId, 1); C.pagosC[m.creditoId]?.push(m); break;
      case 'transferencia': add(C.cuenta, m.cuentaId, -a); add(C.cuenta, m.cuentaDestinoId, a); break;
    }
    if (m.recurrenteId && m.periodo) C.movRec[m.recurrenteId + '|' + m.periodo] = m;
  }
  for (const k of ['cuenta', 'tarjeta', 'credito']) for (const id in C[k]) C[k][id] = r2(C[k][id]);
  return (_calc = C);
}
function cuotasDe(m) { const n = Math.max(1, Math.round(num(m.cuotas)) || 1); const p = Math.min(n - 1, Math.max(0, Math.round(num(m.cuotasPrevias)))); return [n, p]; }

// Tarjetas: ciclos de facturación por índice de mes (año*12+mes)
const effCorte = t => num(t.diaCorte) || (((num(t.diaPago) - 21 + 60) % 30) + 1);
const cutDate = (t, i) => dateIn(Math.floor(i / 12), i % 12, effCorte(t));
const cutIdxOf = (t, d) => { let i = d.getFullYear() * 12 + d.getMonth(); if (d > cutDate(t, i)) i++; return i; };
const dueDate = (t, i) => { const j = num(t.diaPago) <= effCorte(t) ? i + 1 : i; return dateIn(Math.floor(j / 12), j % 12, num(t.diaPago)); };
function facturado(t, i, C) {
  let s = 0;
  for (const m of C.consumos[t.id] || []) { const [n, p] = cuotasDe(m); const k = i - cutIdxOf(t, parse(m.fecha)); if (k >= 0 && k < n - p) s += num(m.monto) / n; }
  return r2(s);
}
function proxTarjeta(t, C) {
  if (!num(t.diaPago)) return { sinFecha: true };
  const hoy = today(), v = t.variacion === '' || t.variacion === undefined ? 3 : num(t.variacion);
  const desde = parse(t.desde) || addDays(hoy, -40);
  const base = cutIdxOf(t, hoy);
  let actual = null;
  for (let i = base - 2; i <= base + 1; i++) if (actual === null && addDays(dueDate(t, i), v) >= hoy) actual = i;
  for (let i = base - 2; i <= base + 1; i++) {
    const corte = cutDate(t, i); let due = dueDate(t, i);
    if (due < desde) continue;
    const est = facturado(t, i, C);
    let exacto = false, total = null, minimo = null;
    const e = t.estado;
    if (e && e.fechaPago && Math.abs(daysBetween(parse(e.fechaPago), due)) <= 12) { due = parse(e.fechaPago); exacto = true; total = num(e.total) || null; minimo = num(e.minimo) || null; }
    if (!exacto && est <= 0 && (i !== actual || C.tarjeta[t.id] <= 0)) continue;
    const pagado = r2(sum((C.pagosT[t.id] || []).filter(p => parse(p.fecha) > corte), p => p.monto));
    const objetivo = exacto ? (total || minimo || 0) : est;
    if (objetivo > 0 ? pagado >= objetivo - 0.01 : pagado > 0) continue;
    if (exacto && minimo && pagado >= minimo - 0.01 && i < base) continue;
    const ini = exacto ? due : addDays(due, -v), fin = exacto ? due : addDays(due, v);
    return { i, corte, due, ini, fin, exacto, monto: exacto ? total : (est || null), minimo, pagado, vencido: fin < hoy, dias: daysBetween(hoy, ini) };
  }
  return null;
}
function proxMensual(item, pagados, v = 0) {
  if (!num(item.dia ?? item.diaPago)) return { sinFecha: true };
  const dia = num(item.dia ?? item.diaPago), hoy = today(), desde = parse(item.desde) || addDays(hoy, -40);
  for (let off = -1; off <= 2; off++) {
    const due = dateIn(hoy.getFullYear(), hoy.getMonth() + off, dia);
    if (addDays(due, v) < desde) continue;
    const per = periodo(due);
    if (pagados(per)) continue;
    const ini = addDays(due, -v), fin = addDays(due, v);
    return { due, ini, fin, per, vencido: fin < hoy, dias: daysBetween(hoy, ini), exacto: !v };
  }
  return null;
}
function creditoTerminado(c, C) {
  if (num(c.cuotasTotales) && C.cuotas[c.id] >= num(c.cuotasTotales)) return true;
  if (num(c.saldoInicial) > 0 && C.credito[c.id] <= 0.009) return true;
  return false;
}
function proxCredito(c, C) {
  if (creditoTerminado(c, C)) return null;
  const pers = new Set((C.pagosC[c.id] || []).map(p => p.periodo));
  const r = proxMensual(c, per => pers.has(per), num(c.variacion));
  if (r && !r.sinFecha) r.monto = num(c.cuota) || null;
  return r;
}
function proxRecurrente(r, C) {
  const x = proxMensual(r, per => !!C.movRec[r.id + '|' + per], 0);
  if (x && !x.sinFecha) x.monto = num(r.monto) || null;
  return x;
}
function alertas() {
  const C = calc(), D = S.data, out = [];
  for (const t of activos(D.tarjetas)) { const p = proxTarjeta(t, C); if (p && !p.sinFecha) out.push({ ...p, kind: 'tarjeta', ref: t, nombre: t.nombre }); else if (p?.sinFecha && C.tarjeta[t.id] > 0) out.push({ kind: 'tarjeta', ref: t, nombre: t.nombre, sinFecha: true }); }
  for (const c of activos(D.creditos)) { const p = proxCredito(c, C); if (p && !p.sinFecha) out.push({ ...p, kind: 'credito', ref: c, nombre: c.nombre }); }
  for (const r of activos(D.recurrentes).filter(r => r.tipo !== 'ingreso')) { const p = proxRecurrente(r, C); if (p && !p.sinFecha) out.push({ ...p, kind: 'fijo', ref: r, nombre: r.nombre }); }
  out.sort((a, b) => (a.sinFecha - b.sinFecha) || (b.vencido - a.vencido) || ((a.ini || 0) - (b.ini || 0)));
  return out;
}
function nivel(a) { if (a.sinFecha) return 'gray'; if (a.vencido) return 'danger'; if (a.dias <= 3) return 'warn'; if (a.dias <= DIAS_ALERTA) return 'soon'; return ''; }
function textoFecha(a) {
  if (a.sinFecha) return 'Configura el día de pago';
  const hoy = today();
  const rango = (a.exacto || +a.ini === +a.fin) ? fcorta(a.due) : (a.ini.getMonth() === a.fin.getMonth() ? `${a.ini.getDate()}–${a.fin.getDate()} ${MESES[a.fin.getMonth()].slice(0, 3)}` : `${fcorta(a.ini)} – ${fcorta(a.fin)}`);
  let cuando;
  if (a.vencido) { const d = daysBetween(a.fin, hoy); cuando = `Vencido hace ${d} día${d === 1 ? '' : 's'}`; }
  else if (a.dias > 1) cuando = `en ${a.dias} días`;
  else if (a.dias === 1) cuando = 'mañana';
  else cuando = (+a.ini === +a.fin || a.exacto) ? (daysBetween(hoy, a.due) === 0 ? 'HOY' : `en ${daysBetween(hoy, a.due)} días`) : 'en ventana de pago';
  return `${rango}${a.exacto || +a.ini === +a.fin ? '' : ' (aprox.)'} · ${cuando}`;
}

// ---------------- render ----------------
const ICONS = {
  inicio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  movimientos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
  cuentas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/></svg>',
  tarjetas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/></svg>',
  pagos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M8 14l2.5 2.5L16 12"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
};
const TABS = [['inicio', 'Inicio'], ['movimientos', 'Movimientos'], ['cuentas', 'Cuentas'], ['tarjetas', 'Tarjetas'], ['pagos', 'Pagos']];
const TITLES = { inicio: 'Resumen', movimientos: 'Movimientos', cuentas: 'Cuentas', tarjetas: 'Tarjetas', pagos: 'Pagos', ajustes: 'Ajustes' };

function render() {
  if (!store) return;
  if (S.loaded.size < COLS.length) { $('#app').innerHTML = '<div class="empty" style="padding-top:40vh">Sincronizando…</div>'; return; }
  const y = window.scrollY, same = S._lastView === S.view;
  const views = { inicio: vInicio, movimientos: vMovs, cuentas: vCuentas, tarjetas: vTarjetas, pagos: vPagos, ajustes: vAjustes };
  $('#app').innerHTML = `
  <header class="top">${S.view === 'ajustes' ? `<button class="iconbtn" data-act="go" data-v="inicio" aria-label="Volver">${ICONS.back}</button>` : ''}<h1>${TITLES[S.view]}</h1>
    ${S.view !== 'ajustes' ? `<button class="iconbtn" data-act="go" data-v="ajustes" aria-label="Ajustes">${ICONS.gear}</button>` : ''}</header>
  <main>${S.modo === 'local' && S.view === 'inicio' ? '<div class="banner">Modo prueba: los datos se guardan solo en este teléfono. Configura Firebase para compartirlos con tu pareja.</div>' : ''}${views[S.view]()}</main>
  ${S.view !== 'ajustes' ? '<button class="fab" data-act="nuevoMov" aria-label="Nuevo movimiento">+</button>' : ''}
  <nav class="tabs">${TABS.map(([k, l]) => `<button class="${S.view === k ? 'on' : ''}" data-act="go" data-v="${k}">${ICONS[k]}<span>${l}</span></button>`).join('')}</nav>`;
  if (same) window.scrollTo(0, y); else window.scrollTo(0, 0);
  S._lastView = S.view;
  actualizarInsignia();
}
function monthSwitcher() { return `<div class="monthsw"><button data-act="mes" data-v="-1" aria-label="Mes anterior">‹</button><b>${fmes(S.mes)}</b><button data-act="mes" data-v="1" aria-label="Mes siguiente">›</button></div>`; }
function alertaRow(a) {
  const nv = nivel(a);
  const icon = a.kind === 'tarjeta' ? '💳' : a.kind === 'credito' ? '🏦' : '📌';
  const sub = a.kind === 'tarjeta' ? (a.exacto ? 'Estado de cuenta' : 'Fecha estimada') : a.kind === 'credito' ? (a.ref.acreedor || 'Crédito') : 'Pago fijo';
  return `<div class="row tap" data-act="pagarAlerta" data-k="${a.kind}" data-id="${esc(a.ref.id)}">
    <div class="ico ${nv === 'danger' ? 'neg' : ''}">${icon}</div>
    <div class="grow"><div class="t">${esc(a.nombre)}</div><div class="s">${esc(sub)} · ${esc(textoFecha(a))}</div></div>
    <div class="amt">${a.monto ? money(a.monto) : '<span class="mut">—</span>'}<br><span class="chip ${nv}">${a.sinFecha ? 'Sin fecha' : a.vencido ? 'Vencido' : a.dias <= 0 ? 'Pagar ya' : a.dias <= 3 ? 'Pronto' : a.dias + ' d'}</span></div></div>`;
}
function resumenMes(mes) {
  const ms = S.data.movimientos.filter(m => (m.fecha || '').startsWith(mes));
  const ing = sum(ms.filter(m => m.tipo === 'ingreso'), m => m.monto);
  const gas = sum(ms.filter(m => m.tipo === 'gasto' || m.tipo === 'consumo'), m => m.monto);
  const gasEf = sum(ms.filter(m => m.tipo === 'gasto'), m => m.monto);
  const pagT = sum(ms.filter(m => m.tipo === 'pagoTarjeta'), m => m.monto);
  const pagC = sum(ms.filter(m => m.tipo === 'pagoCredito'), m => m.monto);
  const cats = {};
  ms.filter(m => m.tipo === 'gasto' || m.tipo === 'consumo').forEach(m => { const k = m.categoria || 'Sin categoría'; cats[k] = (cats[k] || 0) + num(m.monto); });
  return { ms, ing, gas, pagT, pagC, flujo: ing - gasEf - pagT - pagC, cats: Object.entries(cats).sort((a, b) => b[1] - a[1]) };
}

function vInicio() {
  const D = S.data, C = calc();
  const cuentas = D.cuentas;
  const disp = sum(cuentas, c => C.cuenta[c.id]);
  const deudaT = sum(D.tarjetas, t => Math.max(0, C.tarjeta[t.id]));
  const deudaC = sum(D.creditos.filter(c => !creditoTerminado(c, C)), c => Math.max(0, C.credito[c.id]));
  const al = alertas();
  const urg = al.filter(a => !a.sinFecha && (a.vencido || a.dias <= DIAS_ALERTA));
  const venc = al.filter(a => a.vencido).length, pronto = al.filter(a => !a.vencido && !a.sinFecha && a.dias <= 3).length;
  const en30 = al.filter(a => !a.sinFecha && (a.vencido || a.dias <= 30));
  const porPagar = sum(en30, a => a.monto || 0);
  const R = resumenMes(S.mes);
  const porPersona = TITULARES.map(p => [p, sum(cuentas.filter(c => (c.titular || 'Ambos') === p), c => C.cuenta[c.id])]).filter(x => cuentas.some(c => (c.titular || 'Ambos') === x[0]));
  const maxCat = R.cats[0]?.[1] || 1;
  const primeraVez = !D.cuentas.length && !D.tarjetas.length && !D.creditos.length;
  return `
  ${venc ? `<div class="banner danger"><b>${venc} pago${venc > 1 ? 's' : ''} vencido${venc > 1 ? 's' : ''}.</b> Revisa abajo.</div>` : pronto ? `<div class="banner warn"><b>${pronto} pago${pronto > 1 ? 's' : ''}</b> en los próximos 3 días.</div>` : ''}
  ${primeraVez ? `<div class="card"><h2>Empecemos</h2><p style="margin:0 0 6px">Registra tus cuentas, tarjetas y créditos. O carga la plantilla con tus deudas desde <b>Ajustes → Importar</b>.</p>
    <div class="btns"><button class="btn pri" data-act="nuevaCuenta">+ Cuenta</button><button class="btn" data-act="nuevaTarjeta">+ Tarjeta</button><button class="btn" data-act="nuevoCredito">+ Crédito</button></div></div>` : ''}
  <div class="card tap" data-act="go" data-v="cuentas"><h2>Dinero disponible</h2><div class="big ${disp < 0 ? 'neg' : ''}">${money(disp)}</div>
    <div class="mini" style="margin-top:6px">${porPersona.map(([p, v]) => `${esc(p)}: <b>${money(v)}</b>`).join(' &nbsp;·&nbsp; ') || 'Agrega tus cuentas y efectivo'}</div></div>
  <div class="grid2">
    <div class="card kpi tap" data-act="go" data-v="tarjetas"><div class="lbl">Deuda en tarjetas</div><div class="val neg">${money(deudaT)}</div></div>
    <div class="card kpi tap" data-act="go" data-v="pagos"><div class="lbl">Deuda en créditos</div><div class="val neg">${money(deudaC)}</div></div>
  </div>
  <div class="sec"><span>Próximos pagos</span><button class="link" data-act="ics">📅 Recordatorios</button></div>
  <div class="card">${urg.length ? urg.map(alertaRow).join('') : `<div class="empty" style="padding:12px"><b>Nada urgente</b>Sin pagos en los próximos ${DIAS_ALERTA} días.</div>`}
    ${al.length > urg.length ? `<details><summary>Ver todos (${al.length})</summary>${al.filter(a => !urg.includes(a)).map(alertaRow).join('')}</details>` : ''}</div>
  <div class="card"><h2>Próximos 30 días</h2><dl class="dl"><dt>Por pagar (estimado)</dt><dd class="neg">${money(porPagar)}</dd><dt>Disponible hoy</dt><dd>${money(disp)}</dd><dt>Diferencia</dt><dd class="${disp - porPagar < 0 ? 'neg' : 'pos'}">${money(disp - porPagar)}</dd></dl></div>
  <div class="sec"><span>Mes</span></div>${monthSwitcher()}
  <div class="grid2" style="margin-top:10px">
    <div class="card kpi"><div class="lbl">Ingresos</div><div class="val pos">${money(R.ing)}</div></div>
    <div class="card kpi"><div class="lbl">Gastos y consumos</div><div class="val neg">${money(R.gas)}</div></div>
    <div class="card kpi"><div class="lbl">Pagado a deudas</div><div class="val">${money(R.pagT + R.pagC)}</div></div>
    <div class="card kpi"><div class="lbl">Flujo de caja</div><div class="val ${R.flujo < 0 ? 'neg' : 'pos'}">${money(R.flujo)}</div></div>
  </div>
  <div class="card"><h2>Gastos por categoría</h2>${R.cats.length ? R.cats.slice(0, 8).map(([k, v]) => `<div class="catrow"><div class="l"><span>${esc(k)}</span><b>${money(v)}</b></div><div class="bar"><i style="width:${Math.max(3, v / maxCat * 100)}%"></i></div></div>`).join('') : '<div class="mut small">Sin gastos registrados este mes.</div>'}</div>`;
}

function movRow(m) {
  const T = TIPOS[m.tipo] || TIPOS.gasto, n = nameMap();
  const lugar = m.tipo === 'consumo' || m.tipo === 'pagoTarjeta' ? n.t[m.tarjetaId] : m.tipo === 'pagoCredito' ? n.c[m.creditoId] : m.tipo === 'transferencia' ? `${n.a[m.cuentaId] || '?'} → ${n.a[m.cuentaDestinoId] || '?'}` : n.a[m.cuentaId];
  const [nc] = cuotasDe(m);
  const titulo = m.descripcion || m.categoria || T.label;
  const sign = m.tipo === 'ingreso' ? '+' : m.tipo === 'transferencia' ? '' : '−';
  return `<div class="row tap" data-act="editMov" data-id="${esc(m.id)}"><div class="ico ${T.cls}">${T.icon}</div>
   <div class="grow"><div class="t">${esc(titulo)}</div><div class="s">${esc(T.label)}${m.tipo === 'consumo' && nc > 1 ? ` (${nc} cuotas)` : ''} · ${esc(lugar || '—')} · ${esc(m.persona || '')}</div></div>
   <div class="amt ${m.tipo === 'ingreso' ? 'pos' : ''}">${sign}${money(m.monto)}</div></div>`;
}
function nameMap() { const D = S.data, f = a => Object.fromEntries(a.map(x => [x.id, x.nombre])); return { a: f(D.cuentas), t: f(D.tarjetas), c: f(D.creditos) }; }
function vMovs() {
  let ms = S.data.movimientos.filter(m => (m.fecha || '').startsWith(S.mes));
  if (S.fPersona !== 'Todos') ms = ms.filter(m => m.persona === S.fPersona);
  if (S.fTipo !== 'todos') ms = ms.filter(m => m.tipo === S.fTipo);
  ms.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || String(b.creadoEn || '').localeCompare(String(a.creadoEn || '')));
  const groups = {}; ms.forEach(m => (groups[m.fecha] ||= []).push(m));
  const tot = { ing: sum(ms.filter(m => m.tipo === 'ingreso'), m => m.monto), out: sum(ms.filter(m => ['gasto', 'consumo'].includes(m.tipo)), m => m.monto) };
  return `${monthSwitcher()}
  <div class="chips">${['Todos', ...PERSONAS].map(p => `<button class="${S.fPersona === p ? 'on' : ''}" data-act="fPersona" data-v="${esc(p)}">${esc(p)}</button>`).join('')}</div>
  <div class="chips">${[['todos', 'Todo'], ...Object.entries(TIPOS).map(([k, o]) => [k, o.label])].map(([k, l]) => `<button class="${S.fTipo === k ? 'on' : ''}" data-act="fTipo" data-v="${k}">${esc(l)}</button>`).join('')}</div>
  <div class="mini" style="margin:4px 4px 0">${ms.length} movimientos · Ingresos <b class="pos">${money(tot.ing)}</b> · Gastos <b class="neg">${money(tot.out)}</b></div>
  ${ms.length ? Object.entries(groups).map(([f, arr]) => { const d = parse(f); return `<div class="daylbl">${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}</div><div class="card" style="margin-top:0">${arr.map(movRow).join('')}</div>`; }).join('')
      : '<div class="empty"><b>Sin movimientos</b>Toca + para registrar un gasto, ingreso o consumo.</div>'}
  <button class="btn block" data-act="exportCSV">Exportar este mes (CSV / Excel)</button>`;
}
function vCuentas() {
  const D = S.data, C = calc();
  const list = [...D.cuentas].sort(byName);
  const total = sum(list, c => C.cuenta[c.id]);
  const grupos = TITULARES.map(p => [p, list.filter(c => (c.titular || 'Ambos') === p && !c.archivada)]).filter(g => g[1].length);
  const arch = list.filter(c => c.archivada);
  const porBanco = {}; list.forEach(c => { const b = c.tipo === 'Efectivo' ? 'Efectivo' : (c.banco || 'Otros'); porBanco[b] = (porBanco[b] || 0) + C.cuenta[c.id]; });
  return `<div class="card"><h2>Total en cuentas y efectivo</h2><div class="big">${money(total)}</div>
    <dl class="dl">${Object.entries(porBanco).sort((a, b) => b[1] - a[1]).map(([b, v]) => `<dt>${esc(b)}</dt><dd>${money(v)}</dd>`).join('')}</dl>
    <div class="btns"><button class="btn pri" data-act="nuevaCuenta">+ Cuenta / efectivo</button><button class="btn" data-act="transferir">⇄ Transferir</button></div></div>
  ${grupos.map(([p, arr]) => `<div class="sec"><span>${esc(p)}</span><span class="mut" style="text-transform:none">${money(sum(arr, c => C.cuenta[c.id]))}</span></div><div class="card">${arr.map(c => `
    <div class="row tap" data-act="editCuenta" data-id="${esc(c.id)}"><div class="ico">${c.tipo === 'Efectivo' ? '💵' : '🏛'}</div><div class="grow"><div class="t">${esc(c.nombre)}</div><div class="s">${esc([c.banco, c.tipo].filter(Boolean).join(' · '))}</div></div><div class="amt ${C.cuenta[c.id] < 0 ? 'neg' : ''}">${money(C.cuenta[c.id])}</div></div>`).join('')}</div>`).join('')}
  ${arch.length ? `<details><summary>Cuentas ocultas (${arch.length})</summary><div class="card">${arch.map(c => `<div class="row tap" data-act="editCuenta" data-id="${esc(c.id)}"><div class="grow"><div class="t mut">${esc(c.nombre)}</div></div><div class="amt mut">${money(C.cuenta[c.id])}</div></div>`).join('')}</div></details>` : ''}
  ${!list.length ? '<div class="empty"><b>Sin cuentas</b>Agrega cada cuenta bancaria y el efectivo de cada uno, con su saldo actual.</div>' : ''}`;
}
function vTarjetas() {
  const D = S.data, C = calc();
  const list = [...D.tarjetas].sort((a, b) => (!!a.archivada - !!b.archivada) || (!num(a.diaPago) - !num(b.diaPago)) || (C.tarjeta[b.id] - C.tarjeta[a.id]) || byName(a, b));
  const total = sum(list, t => Math.max(0, C.tarjeta[t.id]));
  const hoyIdx = t => cutIdxOf(t, today());
  return `<div class="card"><h2>Deuda total en tarjetas</h2><div class="big neg">${money(total)}</div>
    <div class="btns"><button class="btn pri" data-act="nuevaTarjeta">+ Tarjeta</button><button class="btn" data-act="nuevoMov" data-tipo="consumo">+ Consumo</button></div></div>
  ${list.map(t => {
    const deuda = C.tarjeta[t.id], cupo = num(t.cupo), p = proxTarjeta(t, C);
    const difs = (C.consumos[t.id] || []).map(m => { const [n, pp] = cuotasDe(m); if (n < 2) return null; const st = cutIdxOf(t, parse(m.fecha)), hi = hoyIdx(t); let rest = 0; for (let k = 0; k < n - pp; k++) if (st + k >= hi) rest++; return rest ? { m, n, rest, cuota: num(m.monto) / n } : null; }).filter(Boolean);
    const al = p && !p.sinFecha ? { ...p, kind: 'tarjeta', ref: t, nombre: t.nombre } : null;
    return `<div class="card" ${t.archivada ? 'style="opacity:.55"' : ''}>
      <div class="tc"><div><div class="nm">${esc(t.nombre)}</div><div class="mini">${esc([t.banco, t.titular].filter(Boolean).join(' · '))}</div></div>
        <div style="text-align:right"><div class="b ${deuda > 0 ? 'neg' : ''}" style="font-size:20px">${money(deuda)}</div><div class="mini">deuda actual</div></div></div>
      ${cupo ? `<div class="bar neg"><i style="width:${Math.min(100, Math.max(0, deuda / cupo * 100))}%"></i></div><div class="mini" style="margin-top:4px">Cupo ${money(cupo)} · Disponible <b>${money(cupo - deuda)}</b></div>` : ''}
      <dl class="dl">
        <dt>Corte / pago</dt><dd>${num(t.diaPago) ? `día ${effCorte(t)}${num(t.diaCorte) ? '' : '*'} / día ${num(t.diaPago)} ±${t.variacion === '' || t.variacion === undefined ? 3 : num(t.variacion)}` : '<span class="neg">configurar</span>'}</dd>
        ${al ? `<dt>Próximo pago</dt><dd><span class="chip ${nivel(al)}">${esc(textoFecha(al))}</span></dd><dt>${al.exacto ? 'Total estado de cuenta' : 'Monto estimado (cuotas)'}</dt><dd>${al.monto ? money(al.monto) : '—'}</dd>${al.minimo ? `<dt>Pago mínimo</dt><dd>${money(al.minimo)}</dd>` : ''}${al.pagado ? `<dt>Ya abonado en este ciclo</dt><dd class="pos">${money(al.pagado)}</dd>` : ''}` : `<dt>Próximo pago</dt><dd class="pos">${deuda > 0 ? 'Al día ✓' : 'Sin deuda ✓'}</dd>`}
      </dl>
      ${difs.length ? `<details><summary>Diferidos activos (${difs.length})</summary>${difs.map(d => `<div class="row tap" data-act="editMov" data-id="${esc(d.m.id)}"><div class="grow"><div class="t">${esc(d.m.descripcion || d.m.categoria || 'Consumo')}</div><div class="s">${money(d.m.monto)} en ${d.n} cuotas · faltan ${d.rest}</div></div><div class="amt">${money(d.cuota)}/mes</div></div>`).join('')}</details>` : ''}
      <div class="btns"><button class="btn pri" data-act="pagarTarjeta" data-id="${esc(t.id)}">Pagar</button><button class="btn" data-act="estadoCuenta" data-id="${esc(t.id)}">Estado de cuenta</button><button class="btn" data-act="nuevoMov" data-tipo="consumo" data-tarjeta="${esc(t.id)}">Consumo</button><button class="btn" data-act="editTarjeta" data-id="${esc(t.id)}">Editar</button></div></div>`;
  }).join('')}
  ${list.some(t => num(t.diaPago) && !num(t.diaCorte)) ? '<div class="mini" style="margin:4px">* Día de corte estimado. Ponlo en "Editar" para mayor precisión en las cuotas.</div>' : ''}
  ${!list.length ? '<div class="empty"><b>Sin tarjetas</b>Agrega cada tarjeta con su día de corte y de pago. La app estimará la fecha (±3 días) y te avisará.</div>' : ''}`;
}
function vPagos() {
  const tabs = `<div class="seg" style="margin:6px 0 4px">${[['creditos', 'Créditos y deudas'], ['fijos', 'Pagos fijos']].map(([k, l]) => `<label><input type="radio" name="ptab" ${S.pagosTab === k ? 'checked' : ''} data-act="pagosTab" data-v="${k}"><span data-act="pagosTab" data-v="${k}">${l}</span></label>`).join('')}</div>`;
  return tabs + (S.pagosTab === 'creditos' ? vCreditos() : vFijos());
}
function vCreditos() {
  const D = S.data, C = calc();
  const list = [...D.creditos].sort(byName);
  const vig = list.filter(c => !creditoTerminado(c, C) && !c.archivada), fin = list.filter(c => creditoTerminado(c, C) || c.archivada);
  const card = c => {
    const p = proxCredito(c, C), saldo = C.credito[c.id], pag = C.cuotas[c.id], tot = num(c.cuotasTotales);
    const al = p && !p.sinFecha ? { ...p, kind: 'credito', ref: c, nombre: c.nombre } : null;
    return `<div class="card"><div class="tc"><div><div class="nm">${esc(c.nombre)}</div><div class="mini">${esc([c.tipoCredito, c.acreedor, c.titular].filter(Boolean).join(' · '))}</div></div>
      <div style="text-align:right">${num(c.saldoInicial) || saldo ? `<div class="b neg" style="font-size:20px">${money(saldo)}</div><div class="mini">saldo pendiente</div>` : ''}</div></div>
      ${tot ? `<div class="bar"><i style="width:${Math.min(100, pag / tot * 100)}%"></i></div><div class="mini" style="margin-top:4px">Cuotas pagadas ${pag} de ${tot} · faltan ${Math.max(0, tot - pag)}</div>` : ''}
      <dl class="dl">${num(c.cuota) ? `<dt>Cuota</dt><dd>${money(c.cuota)}</dd>` : ''}${al ? `<dt>Próximo pago</dt><dd><span class="chip ${nivel(al)}">${esc(textoFecha(al))}</span></dd>` : creditoTerminado(c, C) ? '<dt>Estado</dt><dd class="pos">Pagado ✓</dd>' : num(c.diaPago) ? '<dt>Este mes</dt><dd class="pos">Pagado ✓</dd>' : '<dt>Fecha</dt><dd class="mut">sin día fijo</dd>'}</dl>
      ${c.notas ? `<div class="mini" style="margin-top:6px">${esc(c.notas)}</div>` : ''}
      <div class="btns"><button class="btn pri" data-act="pagarCredito" data-id="${esc(c.id)}">Registrar pago</button><button class="btn" data-act="editCredito" data-id="${esc(c.id)}">Editar</button></div></div>`;
  };
  return `<div class="card"><h2>Saldo total de créditos y deudas</h2><div class="big neg">${money(sum(vig, c => Math.max(0, C.credito[c.id])))}</div>
    <div class="mini">Cuotas mensuales: <b>${money(sum(vig, c => c.cuota))}</b></div><div class="btns"><button class="btn pri" data-act="nuevoCredito">+ Crédito o deuda</button></div></div>
  ${vig.map(card).join('')}
  ${fin.length ? `<details><summary>Pagados u ocultos (${fin.length})</summary>${fin.map(card).join('')}</details>` : ''}
  ${!list.length ? '<div class="empty"><b>Sin créditos</b>Agrega préstamos de banco o cooperativa, planes (ej. Chevyplan) y deudas con familiares.</div>' : ''}`;
}
function vFijos() {
  const D = S.data, C = calc(), per = periodo(today());
  const list = [...D.recurrentes].filter(r => !r.archivada).sort((a, b) => num(a.dia) - num(b.dia));
  const row = r => {
    const hecho = C.movRec[r.id + '|' + per];
    const p = proxRecurrente(r, C); const al = p && !p.sinFecha ? { ...p, kind: 'fijo', ref: r, nombre: r.nombre } : null;
    const ing = r.tipo === 'ingreso';
    return `<div class="row"><div class="ico ${ing ? 'pos' : ''}">${ing ? '↗' : '📌'}</div><div class="grow tap" data-act="editFijo" data-id="${esc(r.id)}"><div class="t">${esc(r.nombre)}</div><div class="s">${num(r.dia) ? 'Día ' + num(r.dia) : 'Sin día'} · ${esc(r.categoria || '')} · ${money(r.monto)}</div></div>
      <div class="amt">${hecho ? `<span class="chip">${ing ? 'Recibido' : 'Pagado'} ✓</span>` : `<button class="btn" style="padding:7px 10px" data-act="pagarFijo" data-id="${esc(r.id)}">${ing ? 'Recibí' : 'Pagar'}</button>${al && !ing ? `<br><span class="chip ${nivel(al)}" style="margin-top:4px">${al.vencido ? 'Vencido' : al.dias <= 0 ? 'Hoy' : al.dias + ' d'}</span>` : ''}`}</div></div>`;
  };
  const gas = list.filter(r => r.tipo !== 'ingreso'), ing = list.filter(r => r.tipo === 'ingreso');
  const pend = gas.filter(r => !C.movRec[r.id + '|' + per]);
  return `<div class="card"><h2>${fmes(per)}</h2><dl class="dl"><dt>Gastos fijos del mes</dt><dd>${money(sum(gas, r => r.monto))}</dd><dt>Pendiente de pagar</dt><dd class="neg">${money(sum(pend, r => r.monto))}</dd><dt>Ingresos fijos esperados</dt><dd class="pos">${money(sum(ing, r => r.monto))}</dd></dl>
    <div class="btns"><button class="btn pri" data-act="nuevoFijo">+ Pago o ingreso fijo</button></div></div>
  ${gas.length ? `<div class="sec"><span>Gastos fijos</span></div><div class="card">${gas.map(row).join('')}</div>` : ''}
  ${ing.length ? `<div class="sec"><span>Ingresos fijos</span></div><div class="card">${ing.map(row).join('')}</div>` : ''}
  ${!list.length ? '<div class="empty"><b>Sin pagos fijos</b>Agrega luz, plan celular, IESS, comida, sueldos… y márcalos como pagados cada mes.</div>' : ''}`;
}
function vAjustes() {
  const a = ajustes();
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'no disponible';
  return `<div class="card"><h2>Sesión</h2><div class="b">${esc(S.persona || '')}</div><div class="mini">${S.modo === 'firebase' ? esc(S.user?.email || '') + ' · datos compartidos en la nube' : 'Modo prueba · datos solo en este teléfono'}</div>
    <button class="btn block" data-act="logout">${S.modo === 'firebase' ? 'Cerrar sesión' : 'Cambiar de persona'}</button></div>
  <div class="card"><h2>Recordatorios</h2><p class="small" style="margin:0">Genera un calendario con todos tus pagos mensuales (tarjetas, créditos y pagos fijos) con alarma <b>3 días antes</b> y <b>el mismo día</b>. Ábrelo en el iPhone y elige "Añadir todo". Si lo agregas a un calendario de iCloud compartido, ambos reciben los avisos.</p>
    <button class="btn pri block" data-act="ics">📅 Crear recordatorios de calendario</button>
    <p class="small mut" style="margin:10px 0 0">Insignia con número de pagos pendientes en el ícono de la app: ${esc(perm === 'granted' ? 'activada' : perm)}</p>
    ${perm !== 'granted' && perm !== 'no disponible' ? '<button class="btn block" data-act="permNotif">Activar insignia en el ícono</button>' : ''}</div>
  <div class="card"><h2>Categorías de gasto</h2><textarea id="catsG" rows="6" style="width:100%;font:inherit;font-size:15px;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--tx)">${esc(catsG().join('\n'))}</textarea>
    <h2 style="margin-top:12px">Categorías de ingreso</h2><textarea id="catsI" rows="4" style="width:100%;font:inherit;font-size:15px;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--tx)">${esc(catsI().join('\n'))}</textarea>
    <button class="btn block" data-act="saveCats">Guardar categorías</button></div>
  <div class="card"><h2>Respaldo e importación</h2>
    <button class="btn block" data-act="exportJSON">Descargar respaldo completo (JSON)</button>
    <button class="btn block" data-act="importJSON">Importar plantilla o respaldo (JSON)</button>
    <input type="file" id="fileImp" accept=".json,application/json" class="hidden"></div>
  <p class="mini" style="text-align:center">Finanzas del Hogar v${VERSION}${a.actualizado ? '' : ''}</p>`;
}

// ---------------- hoja / formularios ----------------
function openSheet(title, html, saveLabel = 'Guardar') {
  $('#sheetTitle').textContent = title; $('#sheetBody').innerHTML = html;
  const sv = $('#sheetSave'); sv.textContent = saveLabel; sv.classList.toggle('hidden', !saveLabel); sv.onclick = null;
  $('#sheet').classList.remove('hidden'); document.body.style.overflow = 'hidden';
}
function closeSheet() { $('#sheet').classList.add('hidden'); document.body.style.overflow = ''; }
function fieldHTML(f, val) {
  const v = val ?? f.default ?? '';
  const id = 'f_' + f.name;
  if (f.type === 'hidden') return `<input type="hidden" name="${f.name}" value="${esc(v)}">`;
  let inner;
  switch (f.type) {
    case 'seg': inner = `<div class="seg ${f.wrap ? 'wrap' : ''}">${f.options.map(o => `<label><input type="radio" name="${f.name}" value="${esc(o.value)}" ${String(o.value) === String(v) ? 'checked' : ''}><span>${esc(o.label)}</span></label>`).join('')}</div>`; break;
    case 'select': inner = `<select id="${id}" name="${f.name}">${f.placeholder !== undefined ? `<option value="">${esc(f.placeholder)}</option>` : ''}${f.options.map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`; break;
    case 'textarea': inner = `<textarea id="${id}" name="${f.name}" rows="3">${esc(v)}</textarea>`; break;
    case 'number': inner = `<input id="${id}" name="${f.name}" type="text" inputmode="${f.int ? 'numeric' : 'decimal'}" value="${v === '' ? '' : esc(v)}" placeholder="${esc(f.ph ?? (f.int ? '' : '0.00'))}">`; break;
    case 'date': inner = `<input id="${id}" name="${f.name}" type="date" value="${esc(v)}">`; break;
    case 'checkbox': return `<div class="field" data-field="${f.name}"><label class="chk" style="flex-direction:row;font-weight:400"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''}> ${esc(f.label)}</label></div>`;
    default: inner = `<input id="${id}" name="${f.name}" type="text" value="${esc(v)}" placeholder="${esc(f.ph || '')}" autocapitalize="sentences">`;
  }
  return `<div class="field" data-field="${f.name}"><label for="${id}"><span>${esc(f.label || '')}</span>${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</label>${inner}</div>`;
}
function openForm({ title, fields, values = {}, onSubmit, onDelete, deleteLabel = 'Eliminar', saveLabel = 'Guardar', extra = '' }) {
  openSheet(title, `<form id="frm" autocomplete="off" onsubmit="return false">${fields.map(f => fieldHTML(f, values[f.name])).join('')}${extra}${onDelete ? `<button type="button" class="btn danger block" id="fDel">${esc(deleteLabel)}</button>` : ''}</form>`, saveLabel);
  const frm = $('#frm');
  const getVals = () => {
    const v = {};
    for (const f of fields) {
      if (f.type === 'seg') v[f.name] = frm.querySelector(`[name="${f.name}"]:checked`)?.value;
      else { const el = frm.elements[f.name]; if (!el) continue; v[f.name] = f.type === 'checkbox' ? el.checked : f.type === 'number' ? (el.value.trim() === '' ? '' : num(el.value)) : el.value; }
    }
    return v;
  };
  const refresh = () => {
    const v = getVals();
    for (const f of fields) {
      const w = frm.querySelector(`[data-field="${f.name}"]`); if (!w) continue;
      w.hidden = !!(f.when && !f.when(v));
      if (f.labelFn) w.querySelector('label span').textContent = f.labelFn(v);
    }
  };
  frm.addEventListener('input', refresh); frm.addEventListener('change', refresh); refresh();
  $('#sheetSave').onclick = async () => {
    const v = getVals();
    for (const f of fields) {
      const w = frm.querySelector(`[data-field="${f.name}"]`);
      if (w && w.hidden) { delete v[f.name]; continue; }
      if (f.required && (v[f.name] === '' || v[f.name] === undefined || v[f.name] === null)) { toast(`Falta: ${f.labelFn ? f.labelFn(v) : f.label}`); frm.elements[f.name]?.focus?.(); return; }
    }
    try { const r = await onSubmit(v); if (r === false) return; closeSheet(); }
    catch (e) { console.error(e); toast('Error: ' + e.message); }
  };
  if (onDelete) $('#fDel').onclick = async () => { if (!confirm('¿Eliminar? Esta acción no se puede deshacer.')) return; const r = await onDelete(); if (r === false) return; closeSheet(); toast('Eliminado'); };
}

// ---- movimiento
function movForm(m = null, preset = {}) {
  const D = S.data, C = calc();
  const vals = m ? { ...m } : { tipo: 'gasto', fecha: ymd(today()), persona: defPersona(), cuotas: 1, cuotasPrevias: 0, ...preset };
  if (vals.tipo === 'ingreso') vals.categoriaI = vals.categoria; else vals.categoriaG = vals.categoria;
  if (!m && !vals.cuentaId) { const mias = activos(D.cuentas).filter(c => c.titular === vals.persona); if (mias.length === 1) vals.cuentaId = mias[0].id; }
  const optC = activos(D.cuentas).sort(byName).map(c => ({ value: c.id, label: `${c.nombre}${c.titular ? ' (' + c.titular + ')' : ''} · ${money(C.cuenta[c.id])}` }));
  const optT = activos(D.tarjetas).sort(byName).map(t => ({ value: t.id, label: `${t.nombre}${t.titular ? ' (' + t.titular + ')' : ''}` }));
  const optK = D.creditos.filter(c => !c.archivada).sort(byName).map(c => ({ value: c.id, label: `${c.nombre}${num(c.cuota) ? ' · cuota ' + money(c.cuota) : ''}` }));
  const cg = catsG(), ci = catsI();
  if (vals.categoriaG && !cg.includes(vals.categoriaG)) cg.push(vals.categoriaG);
  if (vals.categoriaI && !ci.includes(vals.categoriaI)) ci.push(vals.categoriaI);
  const fields = [
    { name: 'tipo', type: 'seg', wrap: true, options: Object.entries(TIPOS).map(([k, o]) => ({ value: k, label: o.label })) },
    { name: 'monto', label: 'Monto ($)', type: 'number', required: true },
    { name: 'fecha', label: 'Fecha', type: 'date', required: true },
    { name: 'tarjetaId', label: 'Tarjeta', type: 'select', options: optT, placeholder: optT.length ? 'Selecciona…' : 'Primero agrega una tarjeta', required: true, when: v => ['consumo', 'pagoTarjeta'].includes(v.tipo) },
    { name: 'creditoId', label: 'Crédito / deuda', type: 'select', options: optK, placeholder: optK.length ? 'Selecciona…' : 'Primero agrega un crédito', required: true, when: v => v.tipo === 'pagoCredito' },
    { name: 'cuentaId', label: 'Cuenta', labelFn: v => ({ ingreso: '¿A qué cuenta entra?', transferencia: 'Desde la cuenta', pagoTarjeta: 'Pagado desde', pagoCredito: 'Pagado desde' }[v.tipo] || 'Pagado con (cuenta o efectivo)'), type: 'select', options: optC, placeholder: optC.length ? 'Selecciona…' : 'Primero agrega una cuenta', required: true, when: v => v.tipo !== 'consumo' },
    { name: 'cuentaDestinoId', label: 'Hacia la cuenta', type: 'select', options: optC, placeholder: 'Selecciona…', required: true, when: v => v.tipo === 'transferencia' },
    { name: 'categoriaG', label: 'Categoría', type: 'select', options: cg.map(x => ({ value: x, label: x })), when: v => ['gasto', 'consumo'].includes(v.tipo) },
    { name: 'categoriaI', label: 'Categoría', type: 'select', options: ci.map(x => ({ value: x, label: x })), when: v => v.tipo === 'ingreso' },
    { name: 'cuotas', label: 'Número de cuotas', hint: '1 = corriente. 3, 6, 12… = diferido', type: 'number', int: true, when: v => v.tipo === 'consumo' },
    { name: 'cuotasPrevias', label: 'Cuotas ya cobradas', hint: 'Solo para diferidos que ya venías pagando antes de usar la app (registra el valor total original)', type: 'number', int: true, when: v => v.tipo === 'consumo' && num(v.cuotas) > 1 },
    { name: 'capital', label: 'De este pago, ¿cuánto es abono a capital? (opcional)', hint: 'Si lo dejas vacío, todo el pago se descuenta del saldo', type: 'number', when: v => v.tipo === 'pagoCredito' },
    { name: 'descripcion', label: 'Descripción', type: 'text', ph: 'Ej: Supermaxi, luz diciembre, gasolina…' },
    { name: 'persona', label: '¿Quién lo hizo?', type: 'seg', options: PERSONAS.map(p => ({ value: p, label: p })) },
    { name: 'recurrenteId', type: 'hidden' }, { name: 'periodo', type: 'hidden' },
  ];
  openForm({
    title: m ? 'Editar movimiento' : 'Nuevo movimiento', fields, values: vals,
    onSubmit: async v => {
      const o = { tipo: v.tipo, monto: r2(num(v.monto)), fecha: v.fecha, descripcion: (v.descripcion || '').trim(), persona: v.persona || defPersona() };
      if (!(o.monto > 0)) { toast('El monto debe ser mayor a 0'); return false; }
      switch (v.tipo) {
        case 'gasto': o.cuentaId = v.cuentaId; o.categoria = v.categoriaG; break;
        case 'ingreso': o.cuentaId = v.cuentaId; o.categoria = v.categoriaI; break;
        case 'consumo': { o.tarjetaId = v.tarjetaId; o.categoria = v.categoriaG; o.cuotas = Math.max(1, Math.round(num(v.cuotas)) || 1); o.cuotasPrevias = o.cuotas > 1 ? Math.min(o.cuotas - 1, Math.max(0, Math.round(num(v.cuotasPrevias)))) : 0; break; }
        case 'pagoTarjeta': o.tarjetaId = v.tarjetaId; o.cuentaId = v.cuentaId; break;
        case 'pagoCredito': {
          o.creditoId = v.creditoId; o.cuentaId = v.cuentaId; if (v.capital !== '' && v.capital !== undefined) o.capital = r2(num(v.capital));
          const cr = D.creditos.find(c => c.id === v.creditoId);
          o.periodo = (m && m.tipo === 'pagoCredito' && m.creditoId === v.creditoId && m.periodo) ? m.periodo : (v.periodo || (cr && proxCredito(cr, C)?.per) || v.fecha.slice(0, 7));
          break;
        }
        case 'transferencia': if (v.cuentaId === v.cuentaDestinoId) { toast('Elige cuentas distintas'); return false; } o.cuentaId = v.cuentaId; o.cuentaDestinoId = v.cuentaDestinoId; break;
      }
      if (v.recurrenteId && (v.tipo === 'gasto' || v.tipo === 'ingreso')) { o.recurrenteId = v.recurrenteId; o.periodo = v.periodo; }
      if (m) await store.set('movimientos', m.id, { ...o, creadoPor: m.creadoPor || who(), creadoEn: m.creadoEn || new Date().toISOString(), editadoPor: who() });
      else await store.add('movimientos', { ...o, creadoPor: who(), creadoEn: new Date().toISOString() });
      toast(m ? 'Actualizado ✓' : 'Guardado ✓');
    },
    onDelete: m ? () => store.remove('movimientos', m.id) : null,
  });
}
// ---- cuenta
function cuentaForm(c = null) {
  const C = calc();
  openForm({
    title: c ? 'Editar cuenta' : 'Nueva cuenta o efectivo',
    values: c ? { ...c, saldoActual: C.cuenta[c.id] } : { tipo: 'Ahorros', titular: defPersona() },
    fields: [
      { name: 'nombre', label: 'Nombre', type: 'text', ph: 'Ej: Pichincha ahorros Juan, Efectivo Melissa', required: true },
      { name: 'tipo', label: 'Tipo', type: 'select', options: TIPOS_CUENTA.map(x => ({ value: x, label: x })) },
      { name: 'banco', label: 'Banco / cooperativa', type: 'text', ph: 'Ej: Pichincha, Pacífico, BanEcuador', when: v => v.tipo !== 'Efectivo' },
      { name: 'titular', label: 'Titular', type: 'seg', options: TITULARES.map(p => ({ value: p, label: p })) },
      { name: 'saldoActual', label: 'Saldo actual ($)', hint: c ? 'Si no coincide con el banco, corrígelo aquí y la app ajusta el saldo' : 'Lo que hay hoy en la cuenta', type: 'number' },
      { name: 'archivada', label: 'Ocultar (cuenta cerrada o sin uso)', type: 'checkbox', when: () => !!c },
    ],
    onSubmit: async v => {
      const efecto = c ? C.cuenta[c.id] - num(c.saldoInicial) : 0;
      const o = { nombre: v.nombre.trim(), tipo: v.tipo, banco: v.tipo === 'Efectivo' ? '' : (v.banco || '').trim(), titular: v.titular || 'Ambos', saldoInicial: r2(num(v.saldoActual) - efecto), archivada: !!v.archivada };
      if (c) await store.update('cuentas', c.id, o); else await store.add('cuentas', { ...o, desde: ymd(today()), creadoPor: who() });
    },
    onDelete: c ? () => { const n = S.data.movimientos.filter(m => m.cuentaId === c.id || m.cuentaDestinoId === c.id).length; if (n) { alert(`Esta cuenta tiene ${n} movimientos. Mejor márcala como "Ocultar".`); return false; } return store.remove('cuentas', c.id); } : null,
  });
}
// ---- tarjeta
function tarjetaForm(t = null) {
  const C = calc();
  openForm({
    title: t ? 'Editar tarjeta' : 'Nueva tarjeta de crédito',
    values: t ? { ...t, deudaActual: C.tarjeta[t.id], variacion: t.variacion ?? 3 } : { titular: defPersona(), variacion: 3 },
    fields: [
      { name: 'nombre', label: 'Nombre', type: 'text', ph: 'Ej: Diners Juan, Titanium, Pacífico Mely', required: true },
      { name: 'banco', label: 'Banco / emisor', type: 'text', ph: 'Ej: Diners Club, Banco Pichincha' },
      { name: 'titular', label: 'Titular', type: 'seg', options: TITULARES.map(p => ({ value: p, label: p })) },
      { name: 'cupo', label: 'Cupo total ($)', type: 'number' },
      { name: 'diaCorte', label: 'Día de corte (fecha de cierre)', hint: 'Aparece en tu estado de cuenta. Sirve para calcular las cuotas', type: 'number', int: true, ph: 'Ej: 20' },
      { name: 'diaPago', label: 'Día habitual de pago (fecha máxima)', type: 'number', int: true, ph: 'Ej: 10', required: true },
      { name: 'variacion', label: 'Variación de la fecha (± días)', hint: 'Cuánto se mueve la fecha de pago entre meses. Te avisa desde el día más temprano', type: 'number', int: true },
      { name: 'deudaActual', label: 'Deuda actual total ($)', hint: 'Saldo total que debes hoy, incluyendo diferidos', type: 'number' },
      { name: 'archivada', label: 'Ocultar (tarjeta cancelada)', type: 'checkbox', when: () => !!t },
    ],
    onSubmit: async v => {
      const dp = Math.round(num(v.diaPago)), dc = Math.round(num(v.diaCorte));
      if (dp < 1 || dp > 31 || (dc && (dc < 1 || dc > 31))) { toast('Los días deben estar entre 1 y 31'); return false; }
      const efecto = t ? C.tarjeta[t.id] - num(t.saldoInicial) : 0;
      const o = { nombre: v.nombre.trim(), banco: (v.banco || '').trim(), titular: v.titular || 'Ambos', cupo: r2(num(v.cupo)), diaCorte: dc || '', diaPago: dp, variacion: v.variacion === '' ? 3 : Math.max(0, Math.round(num(v.variacion))), saldoInicial: r2(num(v.deudaActual) - efecto), archivada: !!v.archivada };
      if (t) await store.update('tarjetas', t.id, o); else await store.add('tarjetas', { ...o, desde: ymd(today()), creadoPor: who() });
    },
    onDelete: t ? () => { const n = S.data.movimientos.filter(m => m.tarjetaId === t.id).length; if (n) { alert(`Esta tarjeta tiene ${n} movimientos. Mejor márcala como "Ocultar".`); return false; } return store.remove('tarjetas', t.id); } : null,
  });
}
function estadoForm(t) {
  const C = calc(), p = proxTarjeta(t, C), e = t.estado || {};
  const sug = p && !p.sinFecha ? p.due : null;
  openForm({
    title: 'Estado de cuenta ' + t.nombre,
    values: { fechaPago: e.fechaPago && parse(e.fechaPago) >= addDays(today(), -20) ? e.fechaPago : (sug ? ymd(sug) : ''), total: e.fechaPago && parse(e.fechaPago) >= addDays(today(), -20) ? e.total : (p?.monto || ''), minimo: e.fechaPago && parse(e.fechaPago) >= addDays(today(), -20) ? e.minimo : '' },
    extra: '<p class="small mut">Cuando llegue tu estado de cuenta, registra la fecha máxima de pago exacta y los valores. Así la alerta usa la fecha real en lugar de la estimada.</p>',
    fields: [
      { name: 'fechaPago', label: 'Fecha máxima de pago', type: 'date', required: true },
      { name: 'total', label: 'Valor total a pagar ($)', type: 'number', required: true },
      { name: 'minimo', label: 'Pago mínimo ($)', type: 'number' },
    ],
    onSubmit: v => store.update('tarjetas', t.id, { estado: { fechaPago: v.fechaPago, total: r2(num(v.total)), minimo: r2(num(v.minimo)), registrado: ymd(today()), por: S.persona } }),
  });
}
// ---- crédito
function creditoForm(c = null) {
  const C = calc();
  openForm({
    title: c ? 'Editar crédito / deuda' : 'Nuevo crédito o deuda',
    values: c ? { ...c, saldoActual: C.credito[c.id], cuotasPagadas: C.cuotas[c.id] } : { tipoCredito: TIPOS_CREDITO[0], titular: defPersona(), variacion: 0 },
    fields: [
      { name: 'nombre', label: 'Nombre', type: 'text', ph: 'Ej: Préstamo BanEcuador, Chevyplan, Deuda Fernanda', required: true },
      { name: 'tipoCredito', label: 'Tipo', type: 'select', options: TIPOS_CREDITO.map(x => ({ value: x, label: x })) },
      { name: 'acreedor', label: 'Entidad o persona', type: 'text', ph: 'Ej: BanEcuador, Fodemi, mamá' },
      { name: 'titular', label: '¿De quién es la deuda?', type: 'seg', options: TITULARES.map(p => ({ value: p, label: p })) },
      { name: 'saldoActual', label: 'Saldo pendiente hoy ($)', type: 'number' },
      { name: 'cuota', label: 'Cuota mensual ($)', type: 'number' },
      { name: 'diaPago', label: 'Día de pago de la cuota', hint: 'Déjalo vacío si no tiene fecha fija (ej. deuda con familiar)', type: 'number', int: true },
      { name: 'variacion', label: 'Variación de la fecha (± días)', type: 'number', int: true, when: v => num(v.diaPago) > 0 },
      { name: 'cuotasTotales', label: 'Número total de cuotas', type: 'number', int: true },
      { name: 'cuotasPagadas', label: 'Cuotas ya pagadas', type: 'number', int: true, when: v => num(v.cuotasTotales) > 0 },
      { name: 'notas', label: 'Notas', type: 'textarea' },
      { name: 'archivada', label: 'Ocultar', type: 'checkbox', when: () => !!c },
    ],
    onSubmit: async v => {
      const ef = c ? C.credito[c.id] - num(c.saldoInicial) : 0, efq = c ? C.cuotas[c.id] - num(c.cuotasPagadasInicial) : 0;
      const dp = Math.round(num(v.diaPago)); if (dp && (dp < 1 || dp > 31)) { toast('El día debe estar entre 1 y 31'); return false; }
      const o = { nombre: v.nombre.trim(), tipoCredito: v.tipoCredito, acreedor: (v.acreedor || '').trim(), titular: v.titular || 'Ambos', saldoInicial: r2(num(v.saldoActual) - ef), cuota: r2(num(v.cuota)), diaPago: dp || '', variacion: Math.max(0, Math.round(num(v.variacion))), cuotasTotales: Math.round(num(v.cuotasTotales)) || '', cuotasPagadasInicial: Math.round(num(v.cuotasPagadas) - efq), notas: (v.notas || '').trim(), archivada: !!v.archivada };
      if (c) await store.update('creditos', c.id, o); else await store.add('creditos', { ...o, desde: ymd(today()), creadoPor: who() });
    },
    onDelete: c ? () => { const n = S.data.movimientos.filter(m => m.creditoId === c.id).length; if (n) { alert(`Este crédito tiene ${n} pagos registrados. Mejor márcalo como "Ocultar".`); return false; } return store.remove('creditos', c.id); } : null,
  });
}
// ---- fijo
function fijoForm(r = null) {
  const D = S.data;
  const cats = [...new Set([...catsG(), ...catsI()])];
  openForm({
    title: r ? 'Editar pago fijo' : 'Nuevo pago o ingreso fijo',
    values: r ? { ...r } : { tipo: 'gasto', titular: defPersona(), categoria: catsG()[0] },
    fields: [
      { name: 'tipo', type: 'seg', options: [{ value: 'gasto', label: 'Gasto fijo' }, { value: 'ingreso', label: 'Ingreso fijo' }] },
      { name: 'nombre', label: 'Nombre', type: 'text', ph: 'Ej: Luz Manta, Plan Claro, Sueldo Juan', required: true },
      { name: 'monto', label: 'Monto mensual ($)', type: 'number', required: true },
      { name: 'dia', label: 'Día del mes', hint: 'Déjalo vacío si no tiene fecha fija (ej. comida del mes)', type: 'number', int: true },
      { name: 'categoria', label: 'Categoría', type: 'select', options: cats.map(x => ({ value: x, label: x })) },
      { name: 'cuentaId', label: 'Cuenta habitual', type: 'select', placeholder: '(ninguna)', options: activos(D.cuentas).sort(byName).map(c => ({ value: c.id, label: c.nombre })) },
      { name: 'titular', label: 'Responsable', type: 'seg', options: TITULARES.map(p => ({ value: p, label: p })) },
      { name: 'archivada', label: 'Desactivar (ya no aplica)', type: 'checkbox', when: () => !!r },
    ],
    onSubmit: async v => {
      const o = { tipo: v.tipo, nombre: v.nombre.trim(), monto: r2(num(v.monto)), dia: Math.round(num(v.dia)) || '', categoria: v.categoria, cuentaId: v.cuentaId || '', titular: v.titular || 'Ambos', archivada: !!v.archivada };
      if (r) await store.update('recurrentes', r.id, o); else await store.add('recurrentes', { ...o, desde: ymd(today()), creadoPor: who() });
    },
    onDelete: r ? () => store.remove('recurrentes', r.id) : null,
  });
}
function pagarFijo(r) {
  const C = calc(), p = proxRecurrente(r, C);
  const per = p && !p.sinFecha ? p.per : periodo(today());
  movForm(null, { tipo: r.tipo === 'ingreso' ? 'ingreso' : 'gasto', monto: r.monto, categoria: r.categoria, cuentaId: r.cuentaId || '', descripcion: `${r.nombre} (${fmes(per)})`, recurrenteId: r.id, periodo: per, persona: PERSONAS.includes(r.titular) ? r.titular : defPersona() });
}
function pagarTarjeta(t) {
  const p = proxTarjeta(t, calc());
  const monto = p && !p.sinFecha ? Math.max(0, r2((p.monto || 0) - (p.pagado || 0))) : '';
  movForm(null, { tipo: 'pagoTarjeta', tarjetaId: t.id, monto: monto || '', descripcion: 'Pago ' + t.nombre, persona: PERSONAS.includes(t.titular) ? t.titular : defPersona() });
}
function pagarCredito(c) {
  const p = proxCredito(c, calc());
  movForm(null, { tipo: 'pagoCredito', creditoId: c.id, monto: c.cuota || '', periodo: p && !p.sinFecha ? p.per : '', descripcion: `Cuota ${c.nombre}${p && !p.sinFecha ? ' (' + fmes(p.per) + ')' : ''}`, persona: PERSONAS.includes(c.titular) ? c.titular : defPersona() });
}

// ---------------- calendario (.ics) ----------------
function icsEsc(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
function fold(line) { const out = []; let s = line; while (s.length > 72) { out.push(s.slice(0, 72)); s = ' ' + s.slice(72); } out.push(s); return out.join('\r\n'); }
function crearICS() {
  const D = S.data, C = calc(), hoy = today(), stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const ev = [];
  const push = (id, titulo, desc, dia, count) => {
    const d = Math.min(28, Math.max(1, dia));
    let start = dateIn(hoy.getFullYear(), hoy.getMonth(), d); if (start < hoy) start = dateIn(hoy.getFullYear(), hoy.getMonth() + 1, d);
    const ds = ymd(start).replace(/-/g, ''), de = ymd(addDays(start, 1)).replace(/-/g, '');
    ev.push(['BEGIN:VEVENT', `UID:fh-${id}@finanzas-hogar`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${ds}`, `DTEND;VALUE=DATE:${de}`, `RRULE:FREQ=MONTHLY;BYMONTHDAY=${d}${count ? ';COUNT=' + count : ''}`, `SUMMARY:${icsEsc(titulo)}`, `DESCRIPTION:${icsEsc(desc)}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(titulo)}`, 'TRIGGER:-P2DT15H', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(titulo)}`, 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT'].map(fold).join('\r\n'));
  };
  for (const t of activos(D.tarjetas)) if (num(t.diaPago)) { const v = t.variacion === '' || t.variacion === undefined ? 3 : num(t.variacion); push('t-' + t.id, `💳 Pagar ${t.nombre}`, `Fecha estimada: entre el ${Math.max(1, num(t.diaPago) - v)} y el ${num(t.diaPago) + v} de cada mes. Revisa el valor en la app Finanzas.`, num(t.diaPago) - v); }
  for (const c of activos(D.creditos)) if (num(c.diaPago) && !creditoTerminado(c, C)) { const rest = num(c.cuotasTotales) ? Math.max(1, num(c.cuotasTotales) - C.cuotas[c.id]) : 0; push('c-' + c.id, `🏦 Cuota ${c.nombre}${num(c.cuota) ? ' ' + money(c.cuota) : ''}`, `Pago de crédito${c.acreedor ? ' a ' + c.acreedor : ''}. Regístralo en la app al pagar.`, num(c.diaPago) - num(c.variacion), rest); }
  for (const r of activos(D.recurrentes)) if (r.tipo !== 'ingreso' && num(r.dia)) push('r-' + r.id, `📌 ${r.nombre} ${money(r.monto)}`, 'Pago fijo mensual. Márcalo como pagado en la app.', num(r.dia));
  if (!ev.length) { toast('Primero configura días de pago en tarjetas, créditos o pagos fijos'); return; }
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Finanzas del Hogar//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Pagos del hogar', ...ev, 'END:VCALENDAR'].join('\r\n');
  compartirArchivo(new Blob([ics], { type: 'text/calendar' }), 'pagos-hogar.ics', `${ev.length} recordatorios mensuales`);
}
async function compartirArchivo(blob, nombre, msg) {
  try {
    const file = new File([blob], nombre, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: nombre }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  if (msg) toast(msg);
}

// ---------------- respaldo ----------------
function exportJSON() {
  const out = { app: 'finanzas-hogar', version: VERSION, exportado: new Date().toISOString() };
  for (const c of COLS) out[c] = S.data[c];
  compartirArchivo(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), `respaldo-finanzas-${ymd(today())}.json`, 'Respaldo descargado');
}
function exportCSV() {
  const n = nameMap(), rows = [['Fecha', 'Tipo', 'Descripción', 'Categoría', 'Monto', 'Cuenta', 'Cuenta destino', 'Tarjeta', 'Crédito', 'Cuotas', 'Persona']];
  S.data.movimientos.filter(m => (m.fecha || '').startsWith(S.mes)).sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(m => rows.push([m.fecha, TIPOS[m.tipo]?.label || m.tipo, m.descripcion || '', m.categoria || '', num(m.monto).toFixed(2), n.a[m.cuentaId] || '', n.a[m.cuentaDestinoId] || '', n.t[m.tarjetaId] || '', n.c[m.creditoId] || '', m.cuotas || '', m.persona || '']));
  const csv = '\ufeff' + rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  compartirArchivo(new Blob([csv], { type: 'text/csv' }), `movimientos-${S.mes}.csv`, 'CSV generado');
}
async function importJSON(file) {
  let data; try { data = JSON.parse(await file.text()); } catch { toast('El archivo no es un JSON válido'); return; }
  const cols = COLS.filter(c => Array.isArray(data[c]) && data[c].length);
  if (!cols.length) { toast('El archivo no tiene datos reconocibles'); return; }
  const resumen = cols.map(c => `${data[c].length} ${c}`).join(', ');
  if (!confirm(`Se importarán: ${resumen}.\nLos registros con el mismo identificador se reemplazan. ¿Continuar?`)) return;
  const map = {}; // ids de plantilla (ref) -> ids nuevos
  const hoy = ymd(today());
  for (const c of ['cuentas', 'tarjetas', 'creditos', 'recurrentes', 'ajustes', 'movimientos']) {
    for (const it of data[c] || []) {
      const o = { ...it }; delete o.id; delete o.ref;
      for (const k of ['cuentaId', 'cuentaDestinoId', 'tarjetaId', 'creditoId', 'recurrenteId']) if (o[k] && map[o[k]]) o[k] = map[o[k]];
      if (c !== 'movimientos' && c !== 'ajustes' && !o.desde) o.desde = hoy;
      if (it.id) { await store.set(c, it.id, o); if (it.ref) map[it.ref] = it.id; }
      else { const id = await store.add(c, o); if (it.ref) map[it.ref] = id; }
    }
  }
  toast('Importación completa ✓');
}

// ---------------- insignia / notificaciones ----------------
function actualizarInsignia() {
  try {
    if (!('setAppBadge' in navigator)) return;
    const n = alertas().filter(a => !a.sinFecha && (a.vencido || a.dias <= 3)).length;
    (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => { });
  } catch { }
}
async function pedirPermiso() {
  if (typeof Notification === 'undefined') { toast('En iPhone primero agrega la app a la pantalla de inicio'); return; }
  const r = await Notification.requestPermission(); toast(r === 'granted' ? 'Insignia activada ✓' : 'Permiso no concedido'); render();
}

// ---------------- eventos ----------------
function onClick(e) {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, v = el.dataset.v, id = el.dataset.id, D = S.data;
  const find = (col) => D[col].find(x => x.id === id);
  switch (act) {
    case 'go': S.view = v; render(); break;
    case 'mes': { const [y, m] = S.mes.split('-').map(Number); S.mes = periodo(new Date(y, m - 1 + Number(v), 1)); render(); break; }
    case 'fPersona': S.fPersona = v; render(); break;
    case 'fTipo': S.fTipo = v; render(); break;
    case 'pagosTab': S.pagosTab = v; render(); break;
    case 'closeSheet': closeSheet(); break;
    case 'nuevoMov': movForm(null, { ...(el.dataset.tipo ? { tipo: el.dataset.tipo } : {}), ...(el.dataset.tarjeta ? { tarjetaId: el.dataset.tarjeta } : {}) }); break;
    case 'editMov': { const m = find('movimientos'); if (m) movForm(m); break; }
    case 'nuevaCuenta': cuentaForm(); break;
    case 'editCuenta': cuentaForm(find('cuentas')); break;
    case 'transferir': movForm(null, { tipo: 'transferencia' }); break;
    case 'nuevaTarjeta': tarjetaForm(); break;
    case 'editTarjeta': tarjetaForm(find('tarjetas')); break;
    case 'estadoCuenta': estadoForm(find('tarjetas')); break;
    case 'pagarTarjeta': pagarTarjeta(find('tarjetas')); break;
    case 'nuevoCredito': creditoForm(); break;
    case 'editCredito': creditoForm(find('creditos')); break;
    case 'pagarCredito': pagarCredito(find('creditos')); break;
    case 'nuevoFijo': fijoForm(); break;
    case 'editFijo': fijoForm(find('recurrentes')); break;
    case 'pagarFijo': pagarFijo(find('recurrentes')); break;
    case 'pagarAlerta': {
      const k = el.dataset.k;
      if (k === 'tarjeta') { const t = find('tarjetas'); num(t.diaPago) ? pagarTarjeta(t) : tarjetaForm(t); }
      else if (k === 'credito') pagarCredito(find('creditos'));
      else pagarFijo(find('recurrentes'));
      break;
    }
    case 'ics': crearICS(); break;
    case 'permNotif': pedirPermiso(); break;
    case 'exportJSON': exportJSON(); break;
    case 'exportCSV': exportCSV(); break;
    case 'importJSON': { const f = $('#fileImp'); f.value = ''; f.onchange = () => f.files[0] && importJSON(f.files[0]); f.click(); break; }
    case 'saveCats': {
      const g = $('#catsG').value.split('\n').map(s => s.trim()).filter(Boolean), i = $('#catsI').value.split('\n').map(s => s.trim()).filter(Boolean);
      store.update('ajustes', 'general', { categoriasGasto: g, categoriasIngreso: i }); toast('Categorías guardadas ✓'); break;
    }
    case 'pickPersona': localStorage.setItem('fh_persona', v); S.persona = v; startApp(); break;
    case 'logout':
      if (S.modo === 'firebase') { if (confirm('¿Cerrar sesión en este teléfono?')) FBX.authM.signOut(FBX.auth); }
      else { localStorage.removeItem('fh_persona'); stopApp(); showPersonaPicker(); }
      break;
  }
}

// ---------------- misc ----------------
let _tt;
function toast(msg) { document.querySelectorAll('.toast').forEach(x => x.remove()); const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; document.body.appendChild(d); clearTimeout(_tt); _tt = setTimeout(() => d.remove(), 2600); }
function registerSW() { if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { }); }
document.addEventListener('visibilitychange', () => { if (!document.hidden && store) { _calc = null; scheduleRender(); } });

window.__fh = { S, calc, alertas, proxTarjeta, facturado, cutIdxOf, dueDate, cutDate };
boot();
