// SafeChat - اختيار الأشخاص بالاسم والصورة بدون كتابة رقم
(function () {
  const fetchUsers = (q) => new Promise((r) => socket.emit('users:all', q || '', r));

  // نافذة اختيار مستخدمين: شخص واحد أو عدة أشخاص
  async function pickUsers(opt) {
    const sel = new Map((opt.selected || []).map((u) => [u.phone, u]));
    let all = await fetchUsers('');
    if (opt.withMe) all.unshift({ ...me, name: 'أنا (' + me.name + ')' });
    all = all.filter((u) => !(opt.exclude || []).includes(u.phone));
    modal(`<h3>${esc(opt.title)}</h3>${opt.top || ''}
      <div class="searchbox" style="margin:0 0 10px">${I('search')}<input id="puQ" placeholder="ابحث بالاسم"></div>
      <div id="puList" style="max-height:52vh;overflow:auto;margin:0 -6px;padding:0 6px"></div>
      ${opt.multi ? '<div id="puCount" style="color:var(--dgreen);font-size:13px;margin-top:8px"></div>' : ''}
      <div class="btns">${opt.multi ? '<button class="btn" id="puOk">تم</button>' : ''}<button class="btn gray" id="puCancel">${opt.onCancel ? 'رجوع' : 'إغلاق'}</button></div>`);
    const draw = () => {
      const q = $('puQ').value.trim();
      const list = all.filter((u) => !q || u.name.includes(q) || u.phone.includes(q));
      $('puList').innerHTML = list.length
        ? list.map((u) => `<div class="mem pu" data-p="${u.phone}" style="border-radius:8px;padding:8px 6px">${av(u, 'sm')}<div class="info">${esc(u.name)}<small>${u.online ? '<span style="color:var(--green)">● متصل</span> · ' : ''}${esc(u.about || '')}</small></div>
            ${opt.multi ? `<input type="checkbox" ${sel.has(u.phone) ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--green);pointer-events:none">` : ''}${opt.right ? opt.right(u) : ''}</div>`).join('')
        : '<div class="emptytxt">لا يوجد مستخدمون بعد.<br>اطلب من أصدقائك التسجيل في التطبيق.</div>';
      if (opt.multi) $('puCount').textContent = sel.size ? 'تم اختيار ' + sel.size + ': ' + [...sel.values()].map((u) => u.name).join('، ') : '';
      $('puList').querySelectorAll('.pu').forEach((el) => (el.onclick = (e) => {
        const u = all.find((x) => x.phone === el.dataset.p);
        if (e.target.closest('[data-act]')) return opt.onAct && opt.onAct(e.target.closest('[data-act]').dataset.act, u);
        if (!opt.multi) return opt.onDone([u]);
        sel.has(u.phone) ? sel.delete(u.phone) : sel.set(u.phone, u);
        draw();
      }));
    };
    $('puQ').oninput = draw;
    draw();
    if (opt.multi) $('puOk').onclick = () => opt.onDone([...sel.values()]);
    $('puCancel').onclick = () => (opt.onCancel ? opt.onCancel() : closeModal());
    if (opt.bind) opt.bind();
  }
  window.pickUsers = pickUsers;

  // ===== محادثة جديدة =====
  newChatModal = function () {
    pickUsers({
      title: 'محادثة جديدة',
      top: `<button class="act" id="puG">${I('groups')}<span>مجموعة جديدة</span></button><button class="act" id="puC">${I('shield')}<span>مجتمع جديد</span></button><div class="sec" style="padding:6px 0">كل المستخدمين</div>`,
      bind: () => { $('puG').onclick = () => newGroupModal(); $('puC').onclick = () => newCommunityModal(); },
      onDone: ([u]) => socket.emit('chat:private', u.phone, (r) => {
        if (r.error) return toast(r.error, true);
        closeModal(); tab = 'chats'; renderNav(); renderPanel(); setTimeout(() => openChat(r.chatId), 120);
      }),
    });
  };

  // ===== مجموعة جديدة =====
  let gs = null;
  newGroupModal = function (communityId) {
    gs = { communityId: communityId || null, name: '', avatar: null, teacher: null, members: [] };
    const cm = communityId && communities[communityId];
    if (cm) gs.teacher = { phone: cm.teacher, name: 'معلم المجتمع', avatar: null };
    drawGroup();
  };
  function drawGroup() {
    const cm = gs.communityId && communities[gs.communityId];
    const t = gs.teacher;
    modal(`<h3>${cm ? 'مجموعة جديدة في ' + esc(cm.name) : 'مجموعة جديدة'}</h3>
      <div style="display:flex;gap:12px;align-items:center;margin-bottom:12px"><div id="ngAv" style="cursor:pointer">${av(gs.avatar ? { avatar: gs.avatar } : null, '', true)}</div><input class="field" id="ngName" placeholder="اسم المجموعة (مثلاً: الصف السادس ب)" style="margin:0" value="${esc(gs.name)}"></div>
      <button class="act" id="ngT" style="border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:8px">${t ? av(t, 'sm') : I('teacher')}<span style="flex:1">👨‍🏫 المعلم: <b>${t ? esc(t.phone === me.phone ? 'أنا' : t.name) : 'اضغط للاختيار (إلزامي)'}</b></span></button>
      <button class="act" id="ngM" style="border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:8px">${I('groups')}<span style="flex:1">👥 الأعضاء: <b>${gs.members.length ? gs.members.length + ' أعضاء' : 'اضغط للاختيار'}</b></span></button>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">${gs.members.map((u) => `<span class="chip" style="display:flex;align-items:center;gap:6px;padding:3px 10px 3px 3px">${av(u, '', false, 'width:24px;height:24px')}${esc(u.name)}</span>`).join('')}</div>
      <div class="hint">المعلم ليس عضواً ولا يرى المحادثة، يصله فقط تقرير بالرسائل المخالفة، وهو وحده يعيد فتح المجموعة.</div>
      <div class="err" id="ngE"></div>
      <div class="btns"><button class="btn" id="ngOk">إنشاء المجموعة</button><button class="btn gray" onclick="closeModal()">إلغاء</button></div>`);
    const keep = () => { gs.name = $('ngName').value; };
    $('ngAv').onclick = () => { keep(); pickImage(320, (img) => { gs.avatar = img; drawGroup(); }); };
    $('ngT').onclick = () => { keep(); pickUsers({ title: 'اختر المعلم', withMe: true, onDone: ([u]) => { gs.teacher = u; gs.members = gs.members.filter((m) => m.phone !== u.phone); drawGroup(); }, onCancel: drawGroup }); };
    $('ngM').onclick = () => { keep(); pickUsers({ title: 'اختر أعضاء المجموعة', multi: true, selected: gs.members, exclude: [gs.teacher && gs.teacher.phone].filter(Boolean), onDone: (list) => { gs.members = list; drawGroup(); }, onCancel: drawGroup }); };
    $('ngOk').onclick = () => {
      keep();
      if (!gs.name.trim()) return ($('ngE').textContent = 'اكتب اسم المجموعة');
      if (!gs.teacher) return ($('ngE').textContent = 'اختر المعلم');
      if (!gs.members.length) return ($('ngE').textContent = 'اختر الأعضاء');
      socket.emit('group:create', { name: gs.name, teacher: gs.teacher.phone, phones: gs.members.map((u) => u.phone), communityId: gs.communityId, avatar: gs.avatar }, (r) => {
        if (r.error) return ($('ngE').textContent = r.error);
        closeModal();
        if (gs.teacher.phone === me.phone) { tab = 'reports'; renderNav(); renderPanel(); toast('تم إنشاء المجموعة ✅ أنت المعلم المشرف عليها'); }
        else { tab = 'chats'; renderNav(); renderPanel(); setTimeout(() => openChat(r.chatId), 150); }
      });
    };
  }

  // ===== مجتمع جديد =====
  let cs = null;
  newCommunityModal = function () { cs = { name: '', desc: '', avatar: null, teacher: null }; drawCommunity(); };
  function drawCommunity() {
    const t = cs.teacher;
    modal(`<h3>مجتمع جديد</h3><div class="hint">المجتمع يجمع عدة مجموعات (مثلاً كل صفوف المدرسة) مع مجموعة إعلانات للجميع.</div>
      <div style="display:flex;gap:12px;align-items:center;margin-bottom:10px"><div id="cmAv" style="cursor:pointer">${av(cs.avatar ? { avatar: cs.avatar } : null, '', true, 'border-radius:12px')}</div><input class="field" id="cmName" placeholder="اسم المجتمع (مثلاً: مدرسة النور)" style="margin:0" value="${esc(cs.name)}"></div>
      <textarea class="field" id="cmDesc" rows="2" placeholder="الوصف">${esc(cs.desc)}</textarea>
      <button class="act" id="cmT" style="border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:8px">${t ? av(t, 'sm') : I('teacher')}<span style="flex:1">👨‍🏫 المعلم المسؤول: <b>${t ? esc(t.phone === me.phone ? 'أنا' : t.name) : 'اضغط للاختيار (إلزامي)'}</b></span></button>
      <div class="err" id="cmE"></div>
      <div class="btns"><button class="btn" id="cmOk">إنشاء المجتمع</button><button class="btn gray" onclick="closeModal()">إلغاء</button></div>`);
    const keep = () => { cs.name = $('cmName').value; cs.desc = $('cmDesc').value; };
    $('cmAv').onclick = () => { keep(); pickImage(320, (img) => { cs.avatar = img; drawCommunity(); }); };
    $('cmT').onclick = () => { keep(); pickUsers({ title: 'اختر المعلم المسؤول', withMe: true, onDone: ([u]) => { cs.teacher = u; drawCommunity(); }, onCancel: drawCommunity }); };
    $('cmOk').onclick = () => {
      keep();
      if (!cs.teacher) return ($('cmE').textContent = 'اختر المعلم');
      socket.emit('community:create', { name: cs.name, desc: cs.desc, teacher: cs.teacher.phone, avatar: cs.avatar }, (r) => {
        if (r.error) return ($('cmE').textContent = r.error);
        closeModal(); tab = 'communities'; renderNav(); renderPanel(); toast('تم إنشاء المجتمع ✅');
      });
    };
  }

  // ===== مكالمة جديدة =====
  newCallModal = function () {
    pickUsers({
      title: 'مكالمة جديدة',
      right: (u) => `<button class="ibtn" data-act="a" style="color:var(--dgreen)">${I('phone')}</button><button class="ibtn" data-act="v" style="color:var(--dgreen)">${I('video')}</button>`,
      onAct: (act, u) => { closeModal(); startCall(u.phone, act === 'v'); },
      onDone: ([u]) => { closeModal(); startCall(u.phone, false); },
    });
  };

  // ===== إضافة أعضاء من معلومات المجموعة =====
  const addMembers = (chatId, exclude, after) => pickUsers({
    title: 'إضافة أعضاء', multi: true, exclude,
    onDone: async (list) => {
      for (const u of list) {
        const r = await new Promise((res) => socket.emit('group:add', { chatId, phone: u.phone }, res));
        if (r.error) toast(u.name + ': ' + r.error, true);
      }
      closeModal(); if (list.length) toast('تمت الإضافة ✅'); setTimeout(after, 300);
    },
    onCancel: () => { closeModal(); after(); },
  });
  const _openDrawer = openDrawer;
  openDrawer = function () {
    _openDrawer();
    const b = $('addMem'), c = chats[current];
    if (b && c) b.onclick = () => addMembers(c.id, c.members.map((u) => u.phone).concat(c.teacher ? [c.teacher] : []), openDrawer);
  };
  const _tgm = teacherGroupModal;
  teacherGroupModal = function (id) {
    _tgm(id);
    const g = teacherGroups.find((x) => x.id === id); if (!g) return;
    if ($('tgP')) $('tgP').remove();
    if ($('tgAdd')) { $('tgAdd').textContent = 'إضافة أعضاء'; $('tgAdd').onclick = () => addMembers(id, g.members.map((m) => m.phone).concat([me.phone]), () => teacherGroupModal(id)); }
  };
})();
