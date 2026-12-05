// SafeChat - تطبيق مثل واتساب مع مراقب ذكاء اصطناعي ومعلم لكل مجموعة
const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data.json');
const PRIVATE_UNLOCK_MIN = 5;
const STATUS_HOURS = 24;

const app = express();
// يعمل سواء كانت ملفات الواجهة داخل مجلد public أو بجانب server.js مباشرة
const PUBLIC_DIR = fs.existsSync(path.join(__dirname, 'public', 'index.html')) ? path.join(__dirname, 'public') : __dirname;
const PUBLIC_FILES = ['index.html', 'manifest.json', 'sw.js', 'icon-192.png', 'icon-512.png', 'users.js'];
app.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));
app.get('/:file', (req, res, next) => (PUBLIC_FILES.includes(req.params.file) ? res.sendFile(path.join(PUBLIC_DIR, req.params.file)) : next()));
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 15 * 1024 * 1024 });

// ================= التخزين =================
let db = {};
if (fs.existsSync(DATA_FILE)) {
  try { db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { console.log('data.json تالف، بدء جديد'); }
}
for (const k of ['users', 'chats', 'communities', 'tokens']) db[k] = db[k] || {};
for (const k of ['statuses', 'reports', 'calls']) db[k] = db[k] || [];

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFile(DATA_FILE, JSON.stringify(db), () => {}), 400);
}
const hash = (s) => crypto.createHash('sha256').update('safechat:' + s).digest('hex');
const id = () => crypto.randomBytes(8).toString('hex');
const cleanPhone = (p) => String(p || '').replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 1776).replace(/[^\d+]/g, '').replace(/^\+?972/, '0').replace(/^00/, '+');
const uname = (p) => (db.users[p] ? db.users[p].name : p);

// ================= المراقب الذكي =================
const BAD = {
  'سب وشتم': ['حمار', 'حمير', 'يا كلب', 'انت كلب', 'انتي كلبه', 'يا كلاب', 'خنزير', 'يا حيوان', 'انت حيوان', 'بهيم', 'جحش', 'يا قرد', 'انت قرد', 'يا تيس', 'وسخ', 'حقير', 'زبال', 'زباله', 'واطي', 'سافل', 'يلعن', 'لعنه', 'منيوك', 'شرموط', 'عرص', 'كس', 'طيز', 'خرا', 'زق', 'ابن الكلب', 'يا كلب', 'تفو', 'نذل', 'ساقط', 'حثاله',
    'stupid', 'idiot', 'dumb', 'fuck', 'shit', 'bitch', 'damn', 'bastard', 'asshole', 'moron',
    'מטומטם', 'אידיוט', 'טמבל', 'זבל', 'כלב', 'חמור', 'בן זונה', 'מפגר'],
  'تنمر': ['غبي', 'اغبى', 'متخلف', 'تافه', 'فاشل', 'سمين', 'بشع', 'قبيح', 'اقرع', 'قزم', 'اعمى', 'اطرش', 'معاق', 'يا دب', 'انت دب', 'ما حدا بحبك', 'محدش بيحبك', 'ما حدا بدو اياك', 'كلنا بنكرهك', 'اكرهك', 'بكرهك', 'انت ولا شي', 'ما بتسوى', 'روح موت', 'انقلع', 'اخرس', 'سكر تمك', 'ريحتك', 'شكلك زي', 'شوفوا شكله', 'مش منا', 'اطلع من القروب', 'اطردوه',
    'loser', 'ugly', 'fat', 'nobody likes you', 'hate you', 'shut up', 'go die', 'freak', 'retard',
    'מכוער', 'שמן', 'לוזר', 'סתום', 'שונא אותך', 'אף אחד לא אוהב'],
  'تهديد وعنف': ['بقتلك', 'رح اقتلك', 'بذبحك', 'بضربك', 'رح اضربك', 'بكسرلك', 'بكسر راسك', 'استناني برا', 'بستناك', 'بطخك', 'بموتك', 'بفضحك', 'بنشر صورك',
    'kill you', 'beat you', 'hurt you', 'i will find you', 'אהרוג אותך', 'ארביץ לך'],
  'محتوى غير لائق': ['سكس', 'بورن', 'sex', 'porn', 'nude', 'عاري', 'عاريه', 'ابعتلي صوره', 'ابعتيلي صوره', 'وين ساكن', 'وين ساكنه', 'شو عنوانك', 'لا تقول لاهلك', 'لا تخبري اهلك', 'سر بيني وبينك'],
};
function normalize(t) {
  return String(t || '').toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[0@]/g, 'o').replace(/[1!]/g, 'i').replace(/3/g, 'e').replace(/\$/g, 's')
    .replace(/(.)\1{2,}/g, '$1$1')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ').trim();
}
const RULES = [];
for (const [reason, words] of Object.entries(BAD)) {
  for (const w of words) {
    const ww = normalize(w).replace(/(.)\1+/g, '$1');
    if (!ww) continue;
    const esc = ww.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    RULES.push({ reason, ww, re: new RegExp('(^|\\s)(و|ف|ب|ل|يا|ال|انت|انتي|انتو)?' + esc + '(ه|ها|هم|ين|ات|ك|كم|ي|و)?(?=\\s|$)', 'u') });
  }
}
// جذور الكلمات: تكشف أي صيغة (را اقتلك، رح نقتلك، بدي اقتلك، قتلتك...)
const ROOTS = [
  ['تهديد وعنف', /قتل|ذبح|طعن|نحر|خنق|نطخ|بطخ|اطخ|يطخ|طخك|ضرب(ك|كم|ه|ها|هم)|اضرب|نضرب|بضرب|يضرب|موت(ك|كم)|اموت(ك|كم)|حرق(ك|كم)|احرق|خطف|اخطف|كسر(ك|لك|راس)|اكسر|سكين|مسدس|رصاص|تفجير|افجر|بفجر|عور(ك|ه)|افضح|بفضح|نفضح|kil+|murder|stab|shoot|beat ?(you|u)|הרוג|ארביץ|לרצוח/],
  ['سب وشتم', /حمار|حمير|خنزير|خنازير|حقير|حقيره|شرموط|منيوك|منيك|نيك|عرص|معرص|قحب|زان(ي|يه)|يلعن|ملعون|كس(ك|ها|ه|مك|اختك)|طيز|خرا|ابن ال|بنت ال|تفو|fuck|f\*ck|shit|bitch|asshole|bastard|זונה|מניאק|כוס/],
  ['تنمر', /غب(ي|يه|اء|ا)|اغب(ى|ي)|متخلف|تافه|تفاه|فاشل|معاق|منغول|سمين|سمينه|بشع|بشعه|قبيح|بكره(ك|كم)|اكره(ك|كم)|ما حد ?ا? ?ب(حب|يحب)|ولا حدا ب(حب|يحب)|انقلع|اخرس|انطم|ستر تمك|سكر تم|stupid|idiot|loser|ugly|retard|מטומטם|מפגר|מכוער/],
  ['محتوى غير لائق', /سكس|بورن|عار(ي|يه)|صدر(ك|ها)|porn|sex|nude|nudes/],
];
function ruleCheck(text) {
  const s = ' ' + normalize(text).replace(/(.)\1+/g, '$1') + ' ';
  const singles = s.split(' ').filter((w) => w.length === 1).length;
  const joined = singles >= 3 ? s.replace(/\s+/g, '') : s; // يكشف الكتابة المفرقة: ق ت ل ك
  for (const r of RULES) if (r.re.test(s) || (r.ww.includes(' ') && s.includes(r.ww))) return { bad: true, reason: r.reason };
  for (const [reason, re] of ROOTS) if (re.test(s) || re.test(joined)) return { bad: true, reason };
  return { bad: false };
}
async function aiCheck(text) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    if (process.env.OPENAI_API_KEY) {
      const r = await fetch('https://api.openai.com/v1/moderations', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.OPENAI_API_KEY },
        body: JSON.stringify({ model: 'omni-moderation-latest', input: text }),
      });
      const res = ((await r.json()).results || [])[0];
      if (res && res.flagged) {
        const c = res.categories || {};
        return { bad: true, reason: c.harassment || c['harassment/threatening'] ? 'تنمر' : c.violence ? 'تهديد وعنف' : c.sexual ? 'محتوى غير لائق' : 'محتوى مسيء' };
      }
    } else if (process.env.OLLAMA_URL) {
      const r = await fetch(process.env.OLLAMA_URL.replace(/\/$/, '') + '/api/generate', {
        method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: process.env.OLLAMA_MODEL || 'llama3.1', stream: false,
          prompt: 'أنت مراقب محادثات أطفال في صف مدرسي. حلل الرسالة (عربي/عبري/إنجليزي، فصحى أو عامية). أجب بكلمة واحدة فقط: SAFE أو INSULT أو BULLY أو THREAT أو SEXUAL.\nالرسالة: """' + text + '"""',
        }),
      });
      const a = String((await r.json()).response || '').toUpperCase();
      if (a.includes('BULLY')) return { bad: true, reason: 'تنمر' };
      if (a.includes('INSULT')) return { bad: true, reason: 'سب وشتم' };
      if (a.includes('THREAT')) return { bad: true, reason: 'تهديد وعنف' };
      if (a.includes('SEXUAL')) return { bad: true, reason: 'محتوى غير لائق' };
    }
  } catch (e) { /* الذكاء غير متاح */ } finally { clearTimeout(t); }
  return { bad: false };
}
async function moderate(text) {
  if (!text || !String(text).trim()) return { bad: false };
  const r = ruleCheck(text);
  return r.bad ? r : aiCheck(text);
}

// ================= أدوات =================
const sockets = {}; // phone -> Set
const online = (p) => !!(sockets[p] && sockets[p].size);
function emitTo(phone, ev, data) { (sockets[phone] || []).forEach((s) => s.emit(ev, data)); }
function pubUser(p) {
  const u = db.users[p] || {};
  return { phone: p, name: u.name || p, about: u.about || '', avatar: u.avatar || null, online: online(p), lastSeen: u.lastSeen || null };
}
function contactsOf(phone) {
  const set = new Set();
  for (const c of Object.values(db.chats)) if (c.members.includes(phone)) c.members.forEach((m) => set.add(m));
  set.delete(phone);
  return set;
}
function unreadOf(c, phone) {
  const lr = (c.lastRead && c.lastRead[phone]) || 0;
  return c.messages.filter((m) => m.time > lr && m.from && m.from !== phone).length;
}
function publicChat(c, phone) {
  let name = c.name, avatar = c.avatar || null, other = null;
  if (c.type === 'private') {
    other = c.members.find((m) => m !== phone) || phone;
    name = uname(other); avatar = (db.users[other] || {}).avatar || null;
  }
  return {
    id: c.id, type: c.type, name, avatar, other, desc: c.desc || '',
    admins: c.admins || [], teacher: c.teacher || null, teacherInfo: c.teacher ? pubUser(c.teacher) : null, communityId: c.communityId || null, announce: !!c.announce,
    locked: !!c.locked, lockReason: c.lockReason || null, lockUntil: c.lockUntil || null,
    members: c.members.map(pubUser), last: c.messages[c.messages.length - 1] || null, unread: unreadOf(c, phone),
    lastRead: c.lastRead || {},
  };
}
function publicCommunity(cm, phone) {
  return {
    id: cm.id, name: cm.name, desc: cm.desc || '', avatar: cm.avatar || null, admin: cm.admin, teacher: cm.teacher,
    announceId: cm.announceId,
    groups: cm.groups.filter((g) => db.chats[g]).map((g) => ({ id: g, name: db.chats[g].name, avatar: db.chats[g].avatar || null, member: db.chats[g].members.includes(phone), count: db.chats[g].members.length })),
  };
}
function communitiesOf(phone) {
  return Object.values(db.communities).filter((cm) => cm.admin === phone || cm.groups.some((g) => db.chats[g] && db.chats[g].members.includes(phone)));
}
function teacherGroupsFor(phone) {
  return Object.values(db.chats).filter((c) => c.teacher === phone).map((c) => ({
    id: c.id, name: c.name, avatar: c.avatar || null, locked: !!c.locked, lockReason: c.lockReason || null, isAnnouncement: !!c.isAnnouncement,
    members: c.members.map((m) => ({ phone: m, name: uname(m), avatar: (db.users[m] || {}).avatar || null })),
    strikes: c.strikes || {},
  }));
}
function pushChat(c) {
  c.members.forEach((m) => emitTo(m, 'chat', publicChat(c, m)));
  if (c.teacher) emitTo(c.teacher, 'teacherGroups', teacherGroupsFor(c.teacher));
}
function pushCommunity(cm) {
  const ph = new Set([cm.admin]);
  cm.groups.forEach((g) => db.chats[g] && db.chats[g].members.forEach((m) => ph.add(m)));
  ph.forEach((p) => emitTo(p, 'community', publicCommunity(cm, p)));
}
function syncCommunity(cm) {
  const ann = db.chats[cm.announceId];
  if (!ann) return;
  const set = new Set([cm.admin]);
  cm.groups.forEach((g) => g !== cm.announceId && db.chats[g] && db.chats[g].members.forEach((m) => set.add(m)));
  ann.members = [...set].filter(Boolean);
  pushChat(ann); pushCommunity(cm); save();
}
function addMsg(c, msg) {
  msg.id = id(); msg.time = Date.now();
  c.messages.push(msg);
  if (c.messages.length > 800) c.messages.shift();
  c.members.forEach((m) => emitTo(m, 'message', { chatId: c.id, msg }));
  save();
  return msg;
}
function statusesFor(phone) {
  const now = Date.now(), allowed = contactsOf(phone); allowed.add(phone);
  db.statuses = db.statuses.filter((s) => now - s.time < STATUS_HOURS * 3600000);
  return db.statuses.filter((s) => allowed.has(s.phone)).map((s) => ({ ...s, name: uname(s.phone), avatar: (db.users[s.phone] || {}).avatar || null, viewers: s.phone === phone ? s.viewers.map((v) => ({ phone: v, name: uname(v) })) : undefined, seen: s.viewers.includes(phone) }));
}
const pushStatuses = (phone) => emitTo(phone, 'statuses', statusesFor(phone));
const callsFor = (phone) => db.calls.filter((c) => c.from === phone || c.to === phone).slice(-100).map((c) => ({ ...c, fromName: uname(c.from), toName: uname(c.to) }));
const reportsFor = (phone) => db.reports.filter((r) => r.teacher === phone).slice(-300);

// ================= الإيقاف + تقرير المعلم =================
function teachersFor(c) {
  if (c.teacher) return [c.teacher];
  if (c.type === 'private') {
    const set = new Set();
    for (const g of Object.values(db.chats)) if (g.type === 'group' && g.teacher && c.members.every((m) => g.members.includes(m))) set.add(g.teacher);
    return [...set];
  }
  return c.admins || [];
}
function lockChat(c, who, reason, content) {
  c.locked = true; c.lockReason = reason;
  c.lockUntil = c.type === 'private' ? Date.now() + PRIVATE_UNLOCK_MIN * 60000 : null;
  c.strikes = c.strikes || {}; c.strikes[who] = (c.strikes[who] || 0) + 1;
  const isGroup = c.type === 'group';
  addMsg(c, { system: true, bad: true, text: `⛔ أوقف المراقب الذكي المحادثة.\nالسبب: ${reason} (من ${uname(who)}).\n` + (isGroup ? 'تم إرسال تقرير للمعلم، والمعلم فقط يستطيع إعادة فتحها.' : `تم إرسال تقرير للمعلم. ستفتح تلقائياً بعد ${PRIVATE_UNLOCK_MIN} دقائق.`) });
  const chatName = isGroup ? c.name : c.members.map(uname).join(' ↔ ');
  for (const t of teachersFor(c)) {
    const rep = { id: id(), teacher: t, chatId: c.id, chatName, chatType: c.type, from: who, fromName: uname(who), reason, strikes: c.strikes[who], time: Date.now(), ...content };
    db.reports.push(rep);
    emitTo(t, 'report', rep);
  }
  if (db.reports.length > 3000) db.reports.splice(0, db.reports.length - 3000);
  pushChat(c); save();
}
function unlockChat(c, by) {
  c.locked = false; c.lockReason = null; c.lockUntil = null;
  addMsg(c, { system: true, text: '✅ تمت إعادة فتح المحادثة' + (by ? ' بواسطة المعلم ' + uname(by) : '') + '. الرجاء الالتزام بالاحترام.' });
  pushChat(c);
}
setInterval(() => {
  for (const c of Object.values(db.chats)) if (c.locked && c.lockUntil && Date.now() > c.lockUntil) unlockChat(c, null);
}, 15000);

// ================= المكالمات =================
const activeCalls = {};
function endCall(callId, status) {
  const call = activeCalls[callId];
  if (!call) return;
  delete activeCalls[callId];
  const log = { id: callId, from: call.from, to: call.to, video: call.video, time: call.time, status: status || (call.answeredAt ? 'answered' : 'missed'), duration: call.answeredAt ? Math.round((Date.now() - call.answeredAt) / 1000) : 0 };
  db.calls.push(log); if (db.calls.length > 3000) db.calls.shift(); save();
  [call.from, call.to].forEach((p) => { emitTo(p, 'call:ended', { callId, status: log.status }); emitTo(p, 'calls', callsFor(p)); });
}

// ================= الاتصال =================
io.on('connection', (socket) => {
  let me = null;
  const myChats = () => Object.values(db.chats).filter((c) => c.members.includes(me));
  const presence = () => { const u = pubUser(me); contactsOf(me).forEach((p) => emitTo(p, 'presence', u)); };
  const login = (phone) => {
    me = phone;
    (sockets[me] = sockets[me] || new Set()).add(socket);
    presence();
    return {
      ok: true, user: pubUser(me),
      chats: myChats().map((c) => publicChat(c, me)),
      communities: communitiesOf(me).map((cm) => publicCommunity(cm, me)),
      statuses: statusesFor(me), calls: callsFor(me), reports: reportsFor(me),
      isTeacher: Object.values(db.chats).some((c) => c.teacher === me) || Object.values(db.communities).some((c) => c.teacher === me),
      teacherGroups: teacherGroupsFor(me), stickers: (db.users[me].stickers || []),
    };
  };
  const guard = (cb) => { if (!me) { cb && cb({ error: 'سجّل دخول' }); return false; } return true; };

  socket.on('register', async ({ name, password, avatar }, cb) => {
    if (!name || !name.trim()) return cb({ error: 'اكتب اسمك' });
    if (!password || password.length < 4) return cb({ error: 'كلمة السر 4 أحرف على الأقل' });
    if (!avatar || !String(avatar).startsWith('data:image')) return cb({ error: 'يجب وضع صورة شخصية' });
    if ((await moderate(name)).bad) return cb({ error: 'الاسم غير لائق' });
    let phone;
    do { phone = '05' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'); } while (db.users[phone]);
    db.users[phone] = { phone, name: name.trim().slice(0, 30), pass: hash(password), about: 'مرحباً! أنا أستخدم SafeChat', avatar, stickers: [] };
    const token = id() + id(); db.tokens[token] = phone; save();
    cb({ ...login(phone), token, newPhone: phone });
  });

  socket.on('login', ({ phone, password, token }, cb) => {
    if (token && db.tokens[token] && db.users[db.tokens[token]]) return cb({ ...login(db.tokens[token]), token });
    if (token && !phone) return cb({ error: '' });
    phone = cleanPhone(phone);
    const u = db.users[phone];
    if (!u || u.pass !== hash(password)) return cb({ error: 'الرقم أو كلمة السر خطأ' });
    const tk = id() + id(); db.tokens[tk] = phone; save();
    cb({ ...login(phone), token: tk });
  });
  socket.on('logout', (token) => { delete db.tokens[token]; save(); }); socket.on('users:all', (q, cb) => { if (!me || typeof cb !== 'function') return; q = String(q || '').trim(); cb(Object.keys(db.users).filter((p) => p !== me).map(pubUser).filter((u) => !q || u.name.includes(q) || u.phone.includes(q)).sort((a, b) => (b.online - a.online) || a.name.localeCompare(b.name, 'ar')).slice(0, 1000)); });

  socket.on('profile:update', async ({ name, about, avatar }, cb) => {
    if (!guard(cb)) return;
    if ((await moderate((name || '') + ' ' + (about || ''))).bad) return cb({ error: 'الاسم أو الوصف غير لائق' });
    const u = db.users[me];
    if (name && name.trim()) u.name = name.trim().slice(0, 30);
    if (typeof about === 'string') u.about = about.slice(0, 140);
    if (avatar !== undefined) u.avatar = avatar;
    save(); presence();
    myChats().forEach(pushChat);
    cb({ ok: true, user: pubUser(me) });
  });

  // ---------- محادثات ----------
  socket.on('chat:private', (phone, cb) => {
    if (!guard(cb)) return;
    phone = cleanPhone(phone);
    if (!db.users[phone]) return cb({ error: 'هذا الرقم غير مسجل في التطبيق' });
    if (phone === me) return cb({ error: 'لا يمكنك مراسلة نفسك' });
    let c = Object.values(db.chats).find((x) => x.type === 'private' && x.members.includes(me) && x.members.includes(phone));
    if (!c) { c = { id: id(), type: 'private', members: [me, phone], admins: [], messages: [], lastRead: {} }; db.chats[c.id] = c; save(); }
    pushChat(c); cb({ ok: true, chatId: c.id });
  });

  socket.on('group:create', async ({ name, phones, teacher, communityId, avatar, desc }, cb) => {
    if (!guard(cb)) return;
    if (!name || !name.trim()) return cb({ error: 'اكتب اسم المجموعة' });
    if ((await moderate(name + ' ' + (desc || ''))).bad) return cb({ error: 'الاسم غير لائق' });
    teacher = cleanPhone(teacher);
    if (!teacher) return cb({ error: 'يجب إدخال رقم المعلم' });
    if (!db.users[teacher]) return cb({ error: 'رقم المعلم غير مسجل في التطبيق' });
    const list = [...new Set((phones || []).map(cleanPhone).filter(Boolean))];
    const missing = list.filter((p) => !db.users[p]);
    if (missing.length) return cb({ error: 'أرقام غير مسجلة: ' + missing.join('، ') });
    let cm = null;
    if (communityId) {
      cm = db.communities[communityId];
      if (!cm || cm.admin !== me) return cb({ error: 'فقط مشرف المجتمع يضيف مجموعات' });
    }
    const members = [...new Set([me, ...list])].filter((p) => p !== teacher);
    if (members.length < 1 || (teacher === me && members.length < 1)) return cb({ error: 'أضف أرقام الأعضاء' });
    const admins = members.includes(me) ? [me] : [members[0]];
    const c = { id: id(), type: 'group', name: name.trim().slice(0, 40), desc: (desc || '').slice(0, 200), avatar: avatar || null, members, admins, teacher, communityId: cm ? cm.id : null, announce: false, messages: [], lastRead: {} };
    db.chats[c.id] = c;
    addMsg(c, { system: true, text: `تم إنشاء المجموعة "${c.name}".\n👨‍🏫 المعلم المشرف: ${uname(teacher)} (ليس عضواً ولا يرى المحادثة)\n🛡️ المراقب الذكي يعمل: أي سب أو تنمر يوقف المحادثة ويصل تقرير للمعلم.` });
    pushChat(c);
    if (cm) { cm.groups.push(c.id); syncCommunity(cm); }
    emitTo(teacher, 'teacher', true);
    cb({ ok: true, chatId: c.id });
  });

  const adminChat = (chatId, cb) => {
    const c = db.chats[chatId];
    if (!c || !((c.admins || []).includes(me) || c.teacher === me)) { cb && cb({ error: 'فقط المشرف يستطيع ذلك' }); return null; }
    return c;
  };
  socket.on('group:add', ({ chatId, phone }, cb) => {
    const c = adminChat(chatId, cb); if (!c) return;
    phone = cleanPhone(phone);
    if (!db.users[phone]) return cb({ error: 'الرقم غير مسجل' });
    if (phone === c.teacher) return cb({ error: 'المعلم لا يكون عضواً في المجموعة' });
    if (c.members.includes(phone)) return cb({ error: 'موجود مسبقاً' });
    c.members.push(phone);
    addMsg(c, { system: true, text: `أضاف ${uname(me)} ${uname(phone)}` });
    pushChat(c);
    if (c.communityId && db.communities[c.communityId]) syncCommunity(db.communities[c.communityId]);
    cb({ ok: true });
  });
  socket.on('group:remove', ({ chatId, phone }, cb) => {
    const c = adminChat(chatId, cb); if (!c) return;
    if (phone === me) return cb({ error: 'استخدم الخروج من المجموعة' });
    c.members = c.members.filter((m) => m !== phone); c.admins = c.admins.filter((m) => m !== phone);
    emitTo(phone, 'removed', chatId);
    addMsg(c, { system: true, text: `أزال ${uname(me)} ${uname(phone)}` });
    pushChat(c);
    if (c.communityId && db.communities[c.communityId]) syncCommunity(db.communities[c.communityId]);
    cb({ ok: true });
  });
  socket.on('group:admin', ({ chatId, phone }, cb) => {
    const c = adminChat(chatId, cb); if (!c) return;
    if (c.admins.includes(phone)) { if (c.admins.length === 1) return cb({ error: 'يجب أن يبقى مشرف واحد على الأقل' }); c.admins = c.admins.filter((a) => a !== phone); }
    else c.admins.push(phone);
    pushChat(c); save(); cb({ ok: true });
  });
  socket.on('group:update', async ({ chatId, name, desc, avatar, announce }, cb) => {
    const c = adminChat(chatId, cb); if (!c) return;
    if ((await moderate((name || '') + ' ' + (desc || ''))).bad) return cb({ error: 'غير لائق' });
    if (name && name.trim()) c.name = name.trim().slice(0, 40);
    if (typeof desc === 'string') c.desc = desc.slice(0, 200);
    if (avatar !== undefined) c.avatar = avatar;
    if (typeof announce === 'boolean') { c.announce = announce; addMsg(c, { system: true, text: announce ? '📢 المشرفون فقط يستطيعون الإرسال الآن' : '💬 يستطيع جميع الأعضاء الإرسال الآن' }); }
    pushChat(c); save();
    if (c.communityId && db.communities[c.communityId]) pushCommunity(db.communities[c.communityId]);
    cb({ ok: true });
  });
  socket.on('group:leave', (chatId, cb) => {
    const c = db.chats[chatId];
    if (!c || c.type !== 'group') return cb({ error: 'غير موجود' });
    c.members = c.members.filter((m) => m !== me); c.admins = c.admins.filter((m) => m !== me);
    if (!c.admins.length && c.members.length) c.admins.push(c.members[0]);
    addMsg(c, { system: true, text: `غادر ${uname(me)}` });
    pushChat(c); emitTo(me, 'removed', chatId);
    if (c.communityId && db.communities[c.communityId]) syncCommunity(db.communities[c.communityId]);
    cb({ ok: true });
  });

  // ---------- مجتمعات ----------
  socket.on('community:create', async ({ name, desc, teacher, avatar }, cb) => {
    if (!guard(cb)) return;
    if (!name || !name.trim()) return cb({ error: 'اكتب اسم المجتمع' });
    if ((await moderate(name + ' ' + (desc || ''))).bad) return cb({ error: 'الاسم غير لائق' });
    teacher = cleanPhone(teacher);
    if (!teacher || !db.users[teacher]) return cb({ error: 'رقم المعلم غير مسجل' });
    const cm = { id: id(), name: name.trim().slice(0, 40), desc: (desc || '').slice(0, 300), avatar: avatar || null, admin: me, teacher, groups: [] };
    const ann = { id: id(), type: 'group', name: 'الإعلانات - ' + cm.name, avatar: avatar || null, members: [me], admins: [me], teacher, communityId: cm.id, announce: true, isAnnouncement: true, messages: [], lastRead: {} };
    db.chats[ann.id] = ann; cm.announceId = ann.id; cm.groups.push(ann.id);
    db.communities[cm.id] = cm;
    addMsg(ann, { system: true, text: `📢 مرحباً بكم في مجتمع "${cm.name}". هذه مجموعة الإعلانات، المشرفون فقط يرسلون هنا.` });
    syncCommunity(cm);
    emitTo(teacher, 'teacher', true);
    cb({ ok: true, communityId: cm.id });
  });
  socket.on('community:addGroup', ({ communityId, chatId }, cb) => {
    const cm = db.communities[communityId], c = db.chats[chatId];
    if (!cm || cm.admin !== me) return cb({ error: 'فقط مشرف المجتمع' });
    if (!c || c.type !== 'group' || !c.admins.includes(me)) return cb({ error: 'يجب أن تكون مشرف المجموعة' });
    if (c.communityId) return cb({ error: 'المجموعة داخل مجتمع آخر' });
    c.communityId = cm.id;
    if (!c.teacher) c.teacher = cm.teacher;
    cm.groups.push(c.id);
    addMsg(c, { system: true, text: `تمت إضافة المجموعة إلى مجتمع "${cm.name}"` });
    pushChat(c); syncCommunity(cm); cb({ ok: true });
  });
  socket.on('community:join', ({ chatId }, cb) => {
    if (!guard(cb)) return;
    const c = db.chats[chatId];
    if (!c || !c.communityId) return cb({ error: 'غير موجود' });
    const cm = db.communities[c.communityId];
    const ann = db.chats[cm.announceId];
    if (!ann || !ann.members.includes(me)) return cb({ error: 'لست عضواً في المجتمع' });
    if (!c.members.includes(me)) { c.members.push(me); addMsg(c, { system: true, text: `انضم ${uname(me)} من المجتمع` }); pushChat(c); syncCommunity(cm); }
    cb({ ok: true });
  });

  // ---------- رسائل ----------
  socket.on('history', (chatId, cb) => {
    const c = db.chats[chatId];
    if (!c || !c.members.includes(me)) return cb([]);
    cb(c.messages.slice(-300));
  });
  socket.on('read', (chatId) => {
    const c = db.chats[chatId];
    if (!c || !c.members.includes(me)) return;
    c.lastRead = c.lastRead || {}; c.lastRead[me] = Date.now(); save();
    c.members.forEach((m) => emitTo(m, 'read', { chatId, phone: me, time: c.lastRead[me] }));
  });
  socket.on('typing', ({ chatId, rec }) => {
    const c = db.chats[chatId];
    if (!c || !c.members.includes(me)) return;
    c.members.filter((m) => m !== me).forEach((m) => emitTo(m, 'typing', { chatId, phone: me, name: uname(me), rec: !!rec }));
  });
  socket.on('send', async ({ chatId, text, image, audio, transcript, replyTo, sticker }, cb) => {
    if (!guard(cb)) return;
    const c = db.chats[chatId];
    if (!c || !c.members.includes(me)) return cb({ error: 'غير مسموح' });
    if (c.locked) return cb({ error: '⛔ المحادثة موقوفة: ' + c.lockReason });
    if (c.announce && !c.admins.includes(me)) return cb({ error: 'المشرفون فقط يستطيعون الإرسال هنا' });
    text = String(text || '').slice(0, 3000);
    sticker = sticker ? String(sticker).slice(0, 400000) : null;
    if (!text && !image && !audio && !sticker) return cb({ error: 'رسالة فارغة' });
    const stickerText = sticker && sticker.startsWith('t:') ? sticker.slice(2).split('|')[0] : '';
    const result = await moderate([text, transcript, stickerText].filter(Boolean).join(' '));
    if (result.bad) {
      lockChat(c, me, result.reason, { text: text || stickerText, transcript: transcript || null, audio: audio || null, image: image || null });
      return cb({ error: `⛔ لم تُرسل الرسالة. السبب: ${result.reason}`, blocked: true });
    }
    if (audio && !transcript && c.type === 'group') return cb({ error: 'لم يتم فهم الرسالة الصوتية، تحدث بوضوح وحاول مجدداً' });
    let reply = null;
    if (replyTo) { const r = c.messages.find((m) => m.id === replyTo); if (r) reply = { id: r.id, name: r.name, text: r.deleted ? 'رسالة محذوفة' : (r.text || (r.audio ? '🎤 رسالة صوتية' : r.sticker ? 'ملصق' : '📷 صورة')) }; }
    const msg = addMsg(c, { from: me, name: uname(me), text, image: image || null, audio: audio || null, transcript: transcript || null, sticker, reply, reactions: {} });
    c.lastRead = c.lastRead || {}; c.lastRead[me] = msg.time;
    pushChat(c);
    cb({ ok: true });
  });
  socket.on('msg:delete', ({ chatId, msgId }, cb) => {
    const c = db.chats[chatId];
    if (!c) return cb({ error: 'غير موجود' });
    const m = c.messages.find((x) => x.id === msgId);
    if (!m || (m.from !== me && !(c.admins || []).includes(me))) return cb({ error: 'غير مسموح' });
    Object.assign(m, { deleted: true, text: '', image: null, audio: null, transcript: null, reply: null, sticker: null, reactions: {} });
    c.members.forEach((p) => emitTo(p, 'msg:update', { chatId, msg: m }));
    save(); pushChat(c); cb({ ok: true });
  });

  socket.on('react', ({ chatId, msgId, emoji }) => {
    const c = db.chats[chatId];
    if (!c || !c.members.includes(me) || c.locked) return;
    const m = c.messages.find((x) => x.id === msgId);
    if (!m || m.deleted || m.system) return;
    m.reactions = m.reactions || {};
    if (!emoji || m.reactions[me] === emoji) delete m.reactions[me]; else m.reactions[me] = String(emoji).slice(0, 8);
    c.members.forEach((p) => emitTo(p, 'msg:update', { chatId, msg: m }));
    save();
  });
  socket.on('sticker:add', (img, cb) => {
    if (!guard(cb)) return;
    if (!String(img).startsWith('data:image')) return cb({ error: 'صورة غير صالحة' });
    const u = db.users[me]; u.stickers = u.stickers || [];
    u.stickers.unshift(img); u.stickers = u.stickers.slice(0, 60); save();
    cb({ ok: true, stickers: u.stickers });
  });
  socket.on('sticker:del', (i, cb) => {
    const u = db.users[me]; if (!u) return;
    u.stickers = (u.stickers || []).filter((_, k) => k !== i); save();
    cb && cb({ ok: true, stickers: u.stickers });
  });

  // ---------- المعلم ----------
  socket.on('unlock', (chatId, cb) => {
    const c = db.chats[chatId];
    if (!c || !c.locked) return cb({ error: 'المحادثة غير موقوفة' });
    if (c.type === 'private') return cb({ error: 'ستفتح تلقائياً بعد انتهاء المدة' });
    const allowed = c.teacher ? c.teacher === me : (c.admins || []).includes(me);
    if (!allowed) return cb({ error: 'فقط المعلم يستطيع إعادة فتح المجموعة' });
    unlockChat(c, me); cb({ ok: true });
  });
  socket.on('report:delete', (repId, cb) => {
    db.reports = db.reports.filter((r) => !(r.id === repId && r.teacher === me)); save();
    cb && cb({ ok: true });
  });

  // ---------- الحالات ----------
  socket.on('status:post', async ({ text, bg, image }, cb) => {
    if (!guard(cb)) return;
    if (!text && !image) return cb({ error: 'فارغة' });
    if ((await moderate(text)).bad) return cb({ error: '⛔ لا يمكن نشر هذه الحالة: محتوى مسيء' });
    db.statuses.push({ id: id(), phone: me, text: String(text || '').slice(0, 500), bg: bg || '#00a884', image: image || null, time: Date.now(), viewers: [] });
    save();
    pushStatuses(me); contactsOf(me).forEach(pushStatuses);
    cb({ ok: true });
  });
  socket.on('status:view', (sid) => {
    const s = db.statuses.find((x) => x.id === sid);
    if (!s || s.phone === me || s.viewers.includes(me)) return;
    s.viewers.push(me); save(); pushStatuses(s.phone);
  });
  socket.on('status:delete', (sid, cb) => {
    db.statuses = db.statuses.filter((s) => !(s.id === sid && s.phone === me)); save();
    pushStatuses(me); contactsOf(me).forEach(pushStatuses); cb && cb({ ok: true });
  });

  // ---------- المكالمات (WebRTC) ----------
  socket.on('call:start', ({ to, video }, cb) => {
    if (!guard(cb)) return;
    if (!db.users[to]) return cb({ error: 'غير موجود' });
    const callId = id();
    activeCalls[callId] = { from: me, to, video: !!video, time: Date.now() };
    if (!online(to)) { endCall(callId, 'missed'); return cb({ error: uname(to) + ' غير متصل الآن' }); }
    if (Object.values(activeCalls).some((c) => c !== activeCalls[callId] && (c.from === to || c.to === to))) { endCall(callId, 'busy'); return cb({ error: 'الخط مشغول' }); }
    emitTo(to, 'call:incoming', { callId, from: pubUser(me), video: !!video });
    setTimeout(() => { if (activeCalls[callId] && !activeCalls[callId].answeredAt) endCall(callId, 'missed'); }, 40000);
    cb({ ok: true, callId });
  });
  socket.on('call:answer', ({ callId, accept }) => {
    const call = activeCalls[callId];
    if (!call || call.to !== me) return;
    if (!accept) return endCall(callId, 'rejected');
    call.answeredAt = Date.now();
    emitTo(call.from, 'call:answered', { callId });
    (sockets[me] || []).forEach((s) => s !== socket && s.emit('call:ended', { callId, status: 'other-device' }));
  });
  socket.on('call:signal', ({ callId, data }) => {
    const call = activeCalls[callId];
    if (!call) return;
    const to = call.from === me ? call.to : call.from;
    emitTo(to, 'call:signal', { callId, data });
  });
  socket.on('call:end', (callId) => endCall(callId));

  socket.on('disconnect', () => {
    if (!me || !sockets[me]) return;
    sockets[me].delete(socket);
    if (!online(me)) {
      db.users[me].lastSeen = Date.now(); save(); presence();
      for (const [cid, c] of Object.entries(activeCalls)) if (c.from === me || c.to === me) endCall(cid);
    }
  });
});

server.listen(PORT, () => {
  console.log('✅ SafeChat يعمل: http://localhost:' + PORT);
  console.log('🛡️ المراقب: قواعد' + (process.env.OPENAI_API_KEY ? ' + OpenAI' : process.env.OLLAMA_URL ? ' + Ollama' : ''));
});
