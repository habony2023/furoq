/* واجهة تطبيق فروق الأسعار */
(function () {
  "use strict";
  const F = window.Furoq, $ = id => document.getElementById(id), KEY = "furoq.v1", VERSION = "1.0";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = v => F.parseNum(v);
  const money = n => F.fmt(n, 2), signed = n => (n > 0 ? "+" : n < 0 ? "−" : "") + F.fmt(Math.abs(n), 2), pct = f => (f > 0 ? "+" : f < 0 ? "−" : "") + Math.abs(f * 100).toFixed(2) + "%";

  // ---------- التخزين ----------
  const blank = () => ({ v: 1, lib: [], saved: [], wallet: { contract: "", adv: "25", rows: [{}, {}, {}] }, last: { baseMonth: "" } });
  let db;
  try { db = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || "null") || {}); } catch (e) { db = blank(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch (e) { toast("تعذّر الحفظ على الجهاز"); return false; } };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  let tt; const toast = t => { const el = $("toast"); el.textContent = t; el.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => el.classList.remove("on"), 2200); };

  // ---------- التبويبات ----------
  $("tabs").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return;
    document.querySelectorAll("#tabs button").forEach(x => x.classList.toggle("on", x === b));
    document.querySelectorAll(".screen").forEach(s => s.classList.toggle("on", s.id === b.dataset.s));
    if (b.dataset.s === "s-item") renderItemComps(); if (b.dataset.s === "s-more") renderSaved(); window.scrollTo(0, 0); });

  const msgs = (errors, warnings) => (errors || []).map(e => `<div class="msg bad">${esc(e)}</div>`).join("") + (warnings || []).map(w => `<div class="msg warn">${esc(w)}</div>`).join("");

  // ---------- حفظ نتيجة في السجل ----------
  const saveForm = (holder, record) => {
    const projects = [...new Set(db.saved.map(s => s.project).filter(Boolean))];
    holder.innerHTML = `<div class="card noprint"><h2>حفظ في السجل</h2>
      <div class="grid2"><div><label>المشروع</label><input id="sv-p" list="sv-pl" value="${esc(projects[0] || "")}"><datalist id="sv-pl">${projects.map(p => `<option value="${esc(p)}">`).join("")}</datalist></div>
      <div><label>رقم المستخلص</label><input id="sv-x" class="num" inputmode="numeric"></div></div>
      <button class="btn navy block" style="margin-top:12px" id="sv-go">حفظ</button></div>`;
    $("sv-go").onclick = () => { record.id = uid(); record.at = new Date().toISOString(); record.project = $("sv-p").value.trim() || "بدون مشروع"; record.extract = $("sv-x").value.trim();
      db.saved.push(record); if (save()) { holder.innerHTML = `<div class="msg ok">اتحفظ في السجل.</div>`; toast("اتحفظ"); } };
  };

  // ================= الحاسبة السريعة =================
  let qBase = "bid";
  const qComps = [{ name: "حديد", w: "", base: "", exec: "", stock: "" }];
  $("q-base").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; qBase = b.dataset.v; [...$("q-base").children].forEach(x => x.classList.toggle("on", x === b)); renderQComps(); });
  const renderQComps = () => {
    const stock = $("q-cs").checked, baseLbl = qBase === "bid" ? "رقم أساس فتح المظاريف" : "رقم أساس العقد / الإسناد";
    $("q-comps").innerHTML = qComps.map((c, i) => `<div class="comp" data-i="${i}">
      ${qComps.length > 1 ? `<button class="x" data-del="${i}" aria-label="حذف المكوّن">×</button>` : ""}
      <div class="grid2"><div><label>المكوّن</label><input data-k="name" value="${esc(c.name)}" placeholder="حديد / أسمنت"></div>
      <div><label>الوزن النسبي %</label><input data-k="w" class="num" inputmode="decimal" value="${esc(c.w)}" placeholder="35"></div></div>
      <div class="${stock ? "grid3" : "grid2"}"><div><label>${baseLbl}</label><input data-k="base" class="num" inputmode="decimal" value="${esc(c.base)}"></div>
      <div><label>رقم شهر التنفيذ</label><input data-k="exec" class="num" inputmode="decimal" value="${esc(c.exec)}"></div>
      ${stock ? `<div><label>رقم شهر التشوين</label><input data-k="stock" class="num" inputmode="decimal" value="${esc(c.stock)}" placeholder="اختياري"></div>` : ""}</div></div>`).join("");
    wsumQ();
  };
  const wsumQ = () => { const s = qComps.reduce((t, c) => t + (num(c.w) > 0 ? num(c.w) : 0), 0); $("q-wsum").textContent = "مجموع الأوزان: " + s.toFixed(1) + "%" + (s > 100 ? " — أكبر من 100%" : s > 0 ? " — الباقي " + (100 - s).toFixed(1) + "% جزء ثابت" : ""); };
  $("q-comps").addEventListener("input", e => { const box = e.target.closest(".comp"); if (!box || !e.target.dataset.k) return; qComps[+box.dataset.i][e.target.dataset.k] = e.target.value; if (e.target.dataset.k === "w") wsumQ(); });
  $("q-comps").addEventListener("click", e => { const d = e.target.closest("[data-del]"); if (!d) return; qComps.splice(+d.dataset.del, 1); renderQComps(); });
  $("q-add").onclick = () => { qComps.push({ name: qComps.length === 1 ? "أسمنت" : "", w: "", base: "", exec: "", stock: "" }); renderQComps(); };
  $("q-cs").onchange = renderQComps;
  $("q-calc").onclick = () => {
    const out = $("q-out");
    if (!$("q-c6").checked) { out.innerHTML = `<div class="card stop"><div class="big">لا تُستحق فروق</div><p class="hint">الأعمال المنفذة قبل مرور 6 أشهر على فتح المظاريف الفنية لا تُحسب عنها فروق أسعار. علّم على الشرط لو مرّت المدة.</p></div>`; return; }
    if (!$("q-c3").checked) { out.innerHTML = `<div class="card stop"><div class="big">راجع فترة الحساب</div><p class="hint">تُحسب الفروق كل 3 أشهر. علّم على الشرط لما تكون الفترة 3 أشهر.</p></div>`; return; }
    const stock = $("q-cs").checked;
    const r = F.quick({ qty: num($("q-qty").value), price: num($("q-price").value), comps: qComps.map(c => ({ name: c.name.trim() || "مكوّن", w: num(c.w) / 100, base: num(c.base), exec: num(c.exec), stock: stock && String(c.stock).trim() !== "" ? num(c.stock) : "" })) });
    if (r.errors.length) { out.innerHTML = msgs(r.errors); return; }
    out.innerHTML = `<div class="card result">
      <div class="unit">${esc($("q-name").value.trim() || "فرق السعر")}</div>
      <div class="big">${signed(r.total)}</div>
      <div class="row" style="justify-content:space-between;margin-top:4px"><span class="unit">ج.م · على قيمة ${money(r.value)}</span><span class="tag ${r.move < 0 ? "neg" : ""}">${pct(r.move)}</span></div>
      <table><tr><th>المكوّن</th><th>الأساس ← المستخدم</th><th>الفرق</th></tr>
      ${r.rows.map(x => `<tr><td>${esc(x.comp)} <span class="unit">${(x.w * 100).toFixed(1)}%</span>${x.stock ? `<br><span class="unit">${x.from === "التشوين" ? "رقم التشوين أقل" : "رقم التنفيذ أقل"}</span>` : ""}</td><td class="n">${x.base} → ${x.used}<br><span class="unit">${pct(x.factor)}</span></td><td class="n">${signed(x.amount)}</td></tr>`).join("")}
      </table>
      <p class="unit" style="margin-top:8px">${r.total < 0 ? "فرق بالنقص: يُخصم من المقاول. " : ""}الجزء الثابت ${(100 - r.wsum * 100).toFixed(1)}% بلا فرق.</p></div><div id="q-save"></div>`;
    const rec = { kind: "سريعة", name: $("q-name").value.trim() || "بند", total: r.total, value: r.value, base: qBase === "bid" ? "فتح المظاريف" : "العقد / الإسناد", parts: r.rows.map(x => ({ comp: x.comp, w: x.w, base: x.base, used: x.used, amount: x.amount })) };
    const b = document.createElement("button"); b.className = "btn ghost block noprint"; b.textContent = "حفظ في السجل"; b.onclick = () => saveForm($("q-save"), rec); $("q-save").appendChild(b);
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  renderQComps();

  // ================= البند المتقدم =================
  const iComps = [{ name: "حديد", w: "", series: "", baseMonth: db.last.baseMonth || "", baseValue: "", stock: "", extraMonth: "", extraValue: "" }];
  const renderItemComps = () => {
    const shift = $("i-shift").checked, opts = db.lib.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
    $("i-comps").innerHTML = (db.lib.length ? "" : `<div class="msg warn">مفيش سلاسل أرقام قياسية لسه. أضفها من تبويب «الأرقام».</div>`) + iComps.map((c, i) => `<div class="comp" data-i="${i}">
      ${iComps.length > 1 ? `<button class="x" data-del="${i}" aria-label="حذف المكوّن">×</button>` : ""}
      <div class="grid2"><div><label>المكوّن</label><input data-k="name" value="${esc(c.name)}"></div>
      <div><label>الوزن النسبي %</label><input data-k="w" class="num" inputmode="decimal" value="${esc(c.w)}"></div></div>
      <label>سلسلة الرقم القياسي</label><select data-k="series"><option value="">— اختر —</option>${opts}</select>
      <div class="grid2"><div><label>شهر رقم الأساس</label><input data-k="baseMonth" type="month" value="${esc(c.baseMonth)}"></div>
      <div><label>أو رقم الأساس يدويًا</label><input data-k="baseValue" class="num" inputmode="decimal" value="${esc(c.baseValue)}"></div></div>
      <label>شهر محضر التشوين (للحديد، اختياري)</label><input data-k="stock" type="month" value="${esc(c.stock)}">
      ${shift ? `<div class="grid2"><div><label>شهر أساس الزيادة</label><input data-k="extraMonth" type="month" value="${esc(c.extraMonth)}"></div><div><label>أو رقمه يدويًا</label><input data-k="extraValue" class="num" inputmode="decimal" value="${esc(c.extraValue)}"></div></div>` : ""}
    </div>`).join("");
    [...$("i-comps").querySelectorAll("select[data-k=series]")].forEach((s, i) => { s.value = iComps[i].series; });
  };
  const onComp = e => { const box = e.target.closest(".comp"); if (!box || !e.target.dataset.k) return; iComps[+box.dataset.i][e.target.dataset.k] = e.target.value; };
  $("i-comps").addEventListener("input", onComp); $("i-comps").addEventListener("change", onComp);
  $("i-comps").addEventListener("click", e => { const d = e.target.closest("[data-del]"); if (!d) return; iComps.splice(+d.dataset.del, 1); renderItemComps(); });
  $("i-add").onclick = () => { iComps.push({ name: iComps.length === 1 ? "أسمنت" : "", w: "", series: "", baseMonth: iComps[0].baseMonth, baseValue: "", stock: "", extraMonth: iComps[0].extraMonth, extraValue: "" }); renderItemComps(); };
  $("i-shift").onchange = renderItemComps;
  $("i-lag").onchange = () => { $("i-lagbox").style.display = $("i-lag").checked ? "block" : "none"; };
  $("i-calc").onclick = () => {
    const out = $("i-out"), from = $("i-from").value, to = $("i-to").value, wf = $("i-wfrom").value, wt = $("i-wto").value;
    const pre = [];
    if (!from || !to) pre.push("حدد تاريخ بداية ونهاية فترة المستخلص");
    if ((wf && !wt) || (!wf && wt)) pre.push("اكتب بداية ونهاية البرنامج معًا، أو سيبهم فاضيين");
    if (wf && wt && wf > wt) pre.push("نهاية البرنامج قبل بدايته");
    if (pre.length) { out.innerHTML = msgs(pre); return; }
    const ratioIn = $("i-ratio").value.trim() === "" ? 100 : num($("i-ratio").value);
    const o = { qty: num($("i-qty").value), price: num($("i-price").value), prevQty: $("i-prev").value.trim() === "" ? 0 : num($("i-prev").value), boq: $("i-boq").value.trim() === "" ? null : num($("i-boq").value),
      period: { from, to }, split: $("i-split").checked, win: wf && wt ? { from: wf, to: wt } : null, lag: $("i-lag").checked, planned: $("i-planned").value || null,
      payRatio: ratioIn / 100, zeroIfPartial: $("i-zero").checked, shiftExcess: $("i-shift").checked,
      comps: iComps.map(c => ({ name: c.name.trim() || "مكوّن", w: num(c.w) / 100, series: c.series, baseMonth: c.baseMonth, baseValue: c.baseValue.trim() === "" ? "" : num(c.baseValue), stock: c.stock || null, extraMonth: c.extraMonth, extraValue: String(c.extraValue).trim() === "" ? "" : num(c.extraValue) })) };
    if (o.lag && !o.planned) { out.innerHTML = msgs(["اكتب الشهر المخطط للتأخير"]); return; }
    const r = F.item(o, db.lib);
    if (r.errors.length) { out.innerHTML = msgs(r.errors, r.warnings); return; }
    if (iComps[0].baseMonth) { db.last.baseMonth = iComps[0].baseMonth; save(); }
    const byComp = {}; r.rows.forEach(x => { byComp[x.comp] = (byComp[x.comp] || 0) + x.amount; });
    out.innerHTML = `<div class="card result"><div class="unit">${esc($("i-name").value.trim() || "البند")}</div>
      <div class="big">${signed(r.total)}</div>
      <div class="unit">ج.م · على قيمة ${money(r.value)}${r.pay < 1 ? " · نسبة الصرف " + Math.round(r.pay * 100) + "%" : ""}</div>
      <div class="row" style="margin-top:8px;gap:6px;flex-wrap:wrap">${Object.entries(byComp).map(([k, v]) => `<span class="tag ${v < 0 ? "neg" : ""}" style="flex:none">${esc(k)} ${signed(v)}</span>`).join("")}</div></div>
      ${msgs([], r.warnings)}
      <div class="card"><h2>تفصيل الحساب</h2><table><tr><th>الجزء</th><th>الكمية</th><th>الأساس ← المستخدم</th><th>الفرق</th></tr>
      ${r.rows.map(x => `<tr><td><b>${esc(x.comp)}</b> · ${F.monthName(x.month)}${x.days ? ` <span class="muted">(${x.days} يوم)</span>` : ""}<br><span class="muted">${x.bucket === "داخل المقايسة" ? "داخل المقايسة" : "زيادة حتى 125%"}</span></td><td class="n">${F.fmt(x.qty, 3)}</td><td class="n">${x.base} → ${x.used}<br><span class="muted">${F.monthName(x.usedMonth)} · ${pct(x.factor)}</span></td><td class="n">${signed(x.amount)}</td></tr>`).join("")}
      </table>
      <details style="margin-top:10px"><summary>القاعدة المطبقة لكل شهر</summary><ul class="hint" style="padding-right:18px">${[...new Set(r.rows.map(x => F.monthName(x.month) + " — " + x.comp + ": " + x.rule + " ← " + x.usedLabel + " " + F.monthName(x.usedMonth)))].map(t => `<li>${esc(t)}</li>`).join("")}</ul></details></div>
      <div id="i-save"></div>`;
    const rec = { kind: "بند", name: $("i-name").value.trim() || "بند", total: r.total, value: r.value, period: from + " → " + to, parts: Object.entries(byComp).map(([comp, amount]) => ({ comp, amount })) };
    const b = document.createElement("button"); b.className = "btn ghost block noprint"; b.textContent = "حفظ في السجل"; b.onclick = () => saveForm($("i-save"), rec); $("i-save").appendChild(b);
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // ================= مكتبة الأرقام =================
  const renderLib = () => {
    $("l-list").innerHTML = db.lib.length ? db.lib.map(s => { const ks = Object.keys(s.values).sort(), last = ks.slice(-3);
      return `<div class="card series"><div class="head"><div><b>${esc(s.name)}</b><div class="hint">${ks.length} شهر · من ${F.monthName(ks[0])} إلى ${F.monthName(ks[ks.length - 1])}</div></div>
      <div class="row" style="flex:none;gap:6px"><button class="btn ghost sm" data-edit="${s.id}">تعديل</button><button class="btn ghost sm" data-rm="${s.id}">حذف</button></div></div>
      <div class="hint" style="margin-top:6px" dir="ltr">${last.map(k => k + " : " + s.values[k]).join("  ·  ")}</div></div>`; }).join("")
      : `<div class="card"><p class="hint">لا توجد سلاسل بعد.</p></div>`;
  };
  $("l-save").onclick = () => { const name = $("l-name").value.trim(), p = F.parseSeries($("l-text").value);
    if (!name) { $("l-msg").innerHTML = msgs(["اكتب اسم السلسلة"]); return; }
    if (!Object.keys(p.values).length) { $("l-msg").innerHTML = msgs(["مفيش أرقام صالحة. اكتب سطر لكل شهر مثل 2022-11 253.4"]); return; }
    let s = db.lib.find(x => x.name === name); const isNew = !s; if (!s) { s = { id: uid(), name, values: {} }; db.lib.push(s); }
    Object.assign(s.values, p.values); save(); renderLib();
    $("l-msg").innerHTML = `<div class="msg ok">${isNew ? "اتضافت" : "اتحدثت"} «${esc(name)}»: ${Object.keys(p.values).length} شهر.</div>` + (p.bad.length ? msgs([], ["سطور لم تُقرأ: " + p.bad.slice(0, 5).join(" | ")]) : "");
    $("l-text").value = ""; };
  $("l-clear").onclick = () => { $("l-name").value = ""; $("l-text").value = ""; $("l-msg").innerHTML = ""; };
  $("l-list").addEventListener("click", e => { const ed = e.target.closest("[data-edit]"), rm = e.target.closest("[data-rm]");
    if (ed) { const s = db.lib.find(x => x.id === ed.dataset.edit); $("l-name").value = s.name; $("l-text").value = Object.keys(s.values).sort().map(k => k + " " + s.values[k]).join("\n"); window.scrollTo(0, 0); }
    if (rm) { const s = db.lib.find(x => x.id === rm.dataset.rm); if (confirm("حذف سلسلة «" + s.name + "»؟")) { db.lib = db.lib.filter(x => x !== s); save(); renderLib(); } } });
  renderLib();

  // ================= الوعاء =================
  const renderWRows = () => {
    $("w-contract").value = db.wallet.contract; $("w-adv").value = db.wallet.adv;
    $("w-rows").innerHTML = db.wallet.rows.map((r, i) => `<div class="comp" data-i="${i}"><b>مستخلص جاري ${i + 1}</b>
      <div class="grid3"><div><label>الأعمال التراكمية</label><input data-k="works" class="num" inputmode="decimal" value="${esc(r.works ?? "")}"></div>
      <div><label>رصيد التشوين</label><input data-k="stock" class="num" inputmode="decimal" value="${esc(r.stock ?? "")}" placeholder="0"></div>
      <div><label>صافي فروق ${i + 1}</label><input data-k="pd" class="num" inputmode="decimal" value="${esc(r.pd ?? "")}"></div></div></div>`).join("");
  };
  $("w-rows").addEventListener("input", e => { const box = e.target.closest(".comp"); if (!box) return; db.wallet.rows[+box.dataset.i][e.target.dataset.k] = e.target.value; save(); });
  $("w-contract").oninput = e => { db.wallet.contract = e.target.value; save(); };
  $("w-adv").oninput = e => { db.wallet.adv = e.target.value; save(); };
  $("w-add").onclick = () => { db.wallet.rows.push({}); save(); renderWRows(); };
  $("w-del").onclick = () => { if (db.wallet.rows.length > 1) { db.wallet.rows.pop(); save(); renderWRows(); } };
  $("w-calc").onclick = () => {
    const rows = []; let gap = false;
    db.wallet.rows.forEach(r => { const has = String(r.works ?? "").trim() !== ""; if (!has) { gap = true; return; } if (gap) rows.push(null); rows.push({ works: num(r.works), stock: String(r.stock ?? "").trim() === "" ? 0 : num(r.stock), pd: String(r.pd ?? "").trim() === "" ? 0 : num(r.pd) }); });
    if (rows.includes(null)) { $("w-out").innerHTML = msgs(["فيه مستخلص فاضي في النص. اكتب الأعمال لكل المستخلصات بالترتيب"]); return; }
    const bad = rows.findIndex((r, i) => i > 0 && r.works < rows[i - 1].works);
    const r = F.wallet({ contract: num(db.wallet.contract), advPct: num(db.wallet.adv) / 100, rows });
    if (r.errors.length || !r.rows.length) { $("w-out").innerHTML = msgs(r.errors.length ? r.errors : ["اكتب أعمال مستخلص واحد على الأقل"]); return; }
    $("w-out").innerHTML = (bad > 0 ? msgs([], ["الأعمال التراكمية في مستخلص " + (bad + 1) + " أقل من السابق: راجع الأرقام"]) : "") + `
      <div class="card result"><div class="unit">إجمالي ما يُصرف من الفروق</div>
      <div class="grid2" style="margin-top:6px"><div><div class="unit">بالوعاء</div><div class="big" style="font-size:26px">${money(r.totals.byWallet)}</div></div>
      <div><div class="unit">بالوحدة الحسابية (56.25%)</div><div class="big" style="font-size:26px">${money(r.totals.byUnit)}</div></div></div>
      <div class="unit" style="margin-top:6px">الفرق بين الطريقتين ${signed(r.totals.byWallet - r.totals.byUnit)} ج.م · من إجمالي ${money(r.totals.pd)} · الدفعة المقدمة ${money(r.adv)}</div></div>
      <div class="card"><h2>تفصيل كل مستخلص</h2><table><tr><th>م</th><th>صافي الأعمال</th><th>الوعاء أول الفترة</th><th>النصيب</th><th>بالوعاء / بالوحدة</th></tr>
      ${r.rows.map(x => `<tr><td>${x.n}</td><td class="n">${money(x.net)}</td><td class="n">${money(x.walletStart)}</td><td class="n">${(x.share * 100).toFixed(2)}%<br><span class="muted">من ${money(x.pd)}</span></td><td class="n">${money(x.byWallet)}<br><span class="muted">${money(x.byUnit)}</span></td></tr>`).join("")}
      </table><p class="hint" style="margin-top:8px">الوعاء أول الفترة = رصيد الدفعة المقدمة غير المسترد + التشوين القائم في نهاية المستخلص السابق. يُسترد 25% من قيمة كل مستخلص (أعمال + تشوين).</p></div>`;
  };
  renderWRows();

  // ================= السجل =================
  const renderSaved = () => {
    if (!db.saved.length) { $("m-saved").innerHTML = `<p class="hint" style="margin-top:8px">لا توجد حسابات محفوظة. احسب بندًا واضغط «حفظ في السجل».</p>`; return; }
    const groups = {}; db.saved.forEach(s => { const k = s.project + "||" + (s.extract || ""); (groups[k] = groups[k] || []).push(s); });
    $("m-saved").innerHTML = Object.entries(groups).map(([k, list]) => { const [p, x] = k.split("||"), sum = list.reduce((t, s) => t + s.total, 0);
      return `<div class="series"><div class="head"><b>${esc(p)}${x ? ` <span class="pill">مستخلص ${esc(x)}</span>` : ""}</b><span class="amt" style="direction:ltr;font-weight:800">${signed(sum)}</span></div>
      <div class="list">${list.map(s => `<div class="it"><div>${esc(s.name)} <span class="pill">${esc(s.kind)}</span><div class="hint">${new Date(s.at).toLocaleDateString("ar-EG")}</div></div>
      <div style="text-align:left"><div class="amt">${signed(s.total)}</div><button class="btn ghost sm noprint" style="min-height:32px;margin-top:4px" data-rmrec="${s.id}">حذف</button></div></div>`).join("")}</div></div>`; }).join("");
  };
  $("m-saved").addEventListener("click", e => { const b = e.target.closest("[data-rmrec]"); if (!b) return; if (confirm("حذف هذا الحساب من السجل؟")) { db.saved = db.saved.filter(s => s.id !== b.dataset.rmrec); save(); renderSaved(); } });
  const download = (name, text, type) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  $("m-csv").onclick = () => { if (!db.saved.length) { toast("السجل فاضي"); return; }
    const q = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const lines = [["المشروع", "المستخلص", "البند", "النوع", "التاريخ", "قيمة الأعمال", "الفرق"].map(q).join(",")].concat(db.saved.map(s => [s.project, s.extract, s.name, s.kind, s.at.slice(0, 10), s.value.toFixed(2), s.total.toFixed(2)].map(q).join(",")));
    download("furoq-" + new Date().toISOString().slice(0, 10) + ".csv", "﻿" + lines.join("\r\n"), "text/csv;charset=utf-8"); };
  $("m-print").onclick = () => { const s = $("s-more"); s.classList.add("print"); window.print(); setTimeout(() => s.classList.remove("print"), 500); };

  // تغطية التشوين
  const cov = () => { const t = num($("c-ton").value), sel = +$("c-rate").value, rate = sel || num($("c-custom").value); $("c-custombox").style.display = sel ? "none" : "block";
    if (t > 0 && rate > 0) { $("c-out").style.display = "block"; $("c-out").textContent = "المحضر يغطي " + F.fmt(t * 1000 / rate, 1) + " م³ خرسانة على رقم شهر التشوين، والباقي على رقم التنفيذ."; } else $("c-out").style.display = "none"; };
  ["c-ton", "c-rate", "c-custom"].forEach(id => { $(id).addEventListener("input", cov); $(id).addEventListener("change", cov); });

  // نسخة احتياطية
  $("b-exp").onclick = () => download("furoq-backup-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(db, null, 1), "application/json");
  $("b-imp").onclick = () => $("b-file").click();
  $("b-file").onchange = e => { const f = e.target.files[0]; if (!f) return; const rd = new FileReader();
    rd.onload = () => { try { const d = JSON.parse(rd.result); if (!d || !Array.isArray(d.lib) || !Array.isArray(d.saved)) throw 0;
      if (!confirm("استبدال كل البيانات الحالية بالنسخة المستوردة؟")) return; db = Object.assign(blank(), d); save(); renderLib(); renderWRows(); renderSaved(); toast("اتستوردت النسخة"); }
      catch (err) { toast("الملف ده مش نسخة من التطبيق"); } }; rd.readAsText(f); e.target.value = ""; };
  $("b-ver").textContent = "الإصدار " + VERSION + " · يعمل بدون إنترنت بعد أول فتح";

  // العمل بدون إنترنت
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
