/* محرك حساب فروق الأسعار — يعمل في المتصفح وفي Node للاختبار.
   كل الشهور بصيغة "YYYY-MM"، وكل التواريخ بصيغة "YYYY-MM-DD". */
(function (root) {
  "use strict";
  const F = {};

  // ---------- الشهور والتواريخ ----------
  F.isMonth = m => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
  F.isDate = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + "T00:00:00Z"));
  F.monthOf = d => d.slice(0, 7);
  F.addMonths = (m, n) => { const y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1 + n, yy = y + Math.floor(mo / 12), mm = ((mo % 12) + 12) % 12 + 1; return yy + "-" + String(mm).padStart(2, "0"); };
  F.range = (a, b) => { const out = []; if (!F.isMonth(a) || !F.isMonth(b) || a > b) return out; for (let m = a; m <= b && out.length < 600; m = F.addMonths(m, 1)) out.push(m); return out; };
  const DAY = 86400000, dayNum = d => Date.parse(d + "T00:00:00Z") / DAY;
  // أيام الفترة شاملة البداية والنهاية، موزعة على الشهور
  F.daysSplit = (from, to) => {
    if (!F.isDate(from) || !F.isDate(to) || from > to) return [];
    const out = []; let d = dayNum(from); const end = dayNum(to);
    while (d <= end) {
      const dt = new Date(d * DAY), m = dt.toISOString().slice(0, 7);
      const next = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / DAY, stop = Math.min(next - 1, end);
      out.push({ month: m, days: stop - d + 1 }); d = stop + 1;
    }
    return out;
  };
  F.MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  F.monthName = m => F.isMonth(m) ? F.MONTHS_AR[+m.slice(5, 7) - 1] + " " + m.slice(0, 4) : "—";

  // ---------- قيمة الرقم القياسي ----------
  F.valueAt = (series, m) => { const v = series && series.values ? series.values[m] : undefined; return typeof v === "number" && isFinite(v) && v > 0 ? v : undefined; };

  /* اختيار الرقم القياسي لشهر تنفيذ واحد، بالقواعد المعتمدة:
     - داخل نافذة البرنامج الزمني المعدل: شهر التنفيذ، أو شهر محضر التشوين إن وُجد (الحديد)
     - قبل النافذة أو بعدها: الأقل بين شهر التنفيذ وشهر التشوين وكل شهور النافذة
     - بلا نافذة: شهر التنفيذ، أو الأقل بينه وبين شهر التشوين
     - تأخير بلا عذر عن الشهر المخطط: الأقل بين المخطط وما سبق اختياره */
  F.pickIndex = o => {
    const s = o.series, exec = o.exec, stock = F.isMonth(o.stock) ? o.stock : null, win = o.win && F.isMonth(o.win.from) && F.isMonth(o.win.to) && o.win.from <= o.win.to ? o.win : null;
    const missing = [], cand = (month, label) => { const v = F.valueAt(s, month); if (v === undefined) missing.push(month); return { month, label, value: v }; };
    let pool, rule, where = "none";
    if (win) {
      const inside = exec >= win.from && exec <= win.to;
      where = inside ? "inside" : exec < win.from ? "before" : "after";
      if (inside) { pool = [stock ? cand(stock, "شهر محضر التشوين") : cand(exec, "شهر التنفيذ")]; rule = stock ? "داخل البرنامج: رقم شهر محضر التشوين" : "داخل البرنامج: رقم شهر التنفيذ"; }
      else {
        pool = [cand(exec, "شهر التنفيذ")]; if (stock) pool.push(cand(stock, "شهر محضر التشوين"));
        F.range(win.from, win.to).forEach(m => pool.push(cand(m, "شهر في البرنامج")));
        rule = (where === "before" ? "قبل" : "بعد") + " البرنامج: الأقل بين التنفيذ" + (stock ? " والتشوين" : "") + " وكل شهور البرنامج";
      }
    } else if (stock) { pool = [cand(exec, "شهر التنفيذ"), cand(stock, "شهر محضر التشوين")]; rule = "بلا برنامج: الأقل بين التنفيذ والتشوين"; }
    else { pool = [cand(exec, "شهر التنفيذ")]; rule = "شهر التنفيذ"; }
    if (F.isMonth(o.planned) && exec > o.planned && o.lag) { pool.push(cand(o.planned, "الشهر المخطط")); rule += "، ومع التأخير بلا عذر: الأقل مع الشهر المخطط"; }
    if (missing.length) return { error: "ناقص رقم قياسي لشهر: " + [...new Set(missing)].map(F.monthName).join("، "), missing: [...new Set(missing)] };
    const best = pool.reduce((a, b) => (b.value < a.value ? b : a));
    return { value: best.value, month: best.month, label: best.label, rule, where, pool };
  };

  /* حساب بند في مستخلص.
     o.qty الكمية الحالية، o.price سعر الوحدة، o.prevQty الكمية السابقة، o.boq كمية المقايسة
     o.period {from,to} فترة المستخلص، o.split توزيع الكمية على أيام الفترة، o.exec شهر التنفيذ بدون فترة
     o.win نافذة البرنامج {from,to}، o.planned و o.lag للتأخير بلا عذر
     o.payRatio نسبة الصرف، o.zeroIfPartial صفر حتى الصرف الكامل
     o.shiftExcess أساس جديد لما فوق المقايسة حتى 125%
     o.comps [{name, w, series, baseMonth|baseValue, stock, extraMonth|extraValue}] */
  F.item = (o, lib) => {
    const errors = [], warnings = [], rows = [];
    const qty = +o.qty, price = +o.price, prev = +(o.prevQty || 0), boq = o.boq === "" || o.boq == null ? null : +o.boq;
    if (!(qty > 0)) errors.push("الكمية الحالية لازم تكون أكبر من صفر");
    if (!(price > 0)) errors.push("سعر الوحدة لازم يكون أكبر من صفر");
    if (!(prev >= 0)) errors.push("الكمية السابقة غير صحيحة");
    if (boq !== null && !(boq > 0)) errors.push("كمية المقايسة غير صحيحة");
    const comps = (o.comps || []).filter(c => c && +c.w > 0);
    if (!comps.length) errors.push("أضف مكوّنًا واحدًا على الأقل بوزن نسبي");
    const wsum = comps.reduce((t, c) => t + +c.w, 0);
    if (wsum > 1.000001) errors.push("مجموع الأوزان النسبية " + (wsum * 100).toFixed(1) + "% أكبر من 100%");
    let ratio = o.payRatio === "" || o.payRatio == null ? 1 : +o.payRatio;
    if (!(ratio >= 0 && ratio <= 1)) errors.push("نسبة الصرف بين 0 و 100%");
    // الأجزاء الزمنية
    let parts;
    if (o.period && F.isDate(o.period.from) && F.isDate(o.period.to)) {
      const days = F.daysSplit(o.period.from, o.period.to); if (!days.length) errors.push("تاريخ نهاية الفترة قبل بدايتها");
      const total = days.reduce((t, d) => t + d.days, 0);
      parts = o.split ? days.map(d => ({ month: d.month, share: d.days / total, days: d.days })) : [{ month: F.monthOf(o.period.to), share: 1, days: total }];
    } else if (F.isMonth(o.exec)) parts = [{ month: o.exec, share: 1 }];
    else { errors.push("حدد فترة المستخلص أو شهر التنفيذ"); parts = []; }
    // شرائح المقايسة
    let buckets = [{ key: "boq", label: "داخل المقايسة", qty }], beyond = 0;
    if (boq !== null && boq > 0 && qty > 0) {
      const after = prev + qty, within = Math.max(0, Math.min(after, boq) - Math.min(prev, boq));
      const upto = Math.max(0, Math.min(after, boq * 1.25) - Math.max(prev, boq));
      beyond = Math.max(0, qty - within - upto);
      buckets = [{ key: "boq", label: "داخل المقايسة", qty: within }, { key: "x25", label: "فوق المقايسة حتى 125%", qty: upto }].filter(b => b.qty > 1e-9);
      if (beyond > 1e-9) warnings.push("كمية " + F.fmt(beyond, 3) + " فوق 125% من المقايسة لم تُحسب: تُعامل خارج العقد الأساسي");
    }
    if (errors.length) return { errors, warnings, rows: [], total: 0 };
    const pay = o.zeroIfPartial && ratio < 1 ? 0 : ratio;
    if (o.zeroIfPartial && ratio < 1) warnings.push("البند مصروف بنسبة " + Math.round(ratio * 100) + "%: الفرق صفر حتى الصرف الكامل");
    let total = 0;
    for (const c of comps) {
      const s = lib && c.series ? lib.find(x => x.id === c.series) : null;
      const baseOf = (month, value, label) => { if (+value > 0) return +value; const v = F.valueAt(s, month); if (v === undefined) errors.push(label + " لـ«" + c.name + "»: لا يوجد رقم قياسي لشهر " + F.monthName(month)); return v; };
      const base = baseOf(c.baseMonth, c.baseValue, "رقم الأساس");
      const extra = o.shiftExcess ? baseOf(c.extraMonth, c.extraValue, "أساس ما فوق المقايسة") : base;
      if (!s) { errors.push("اختر سلسلة الرقم القياسي لـ«" + c.name + "»"); continue; }
      for (const p of parts) {
        const pick = F.pickIndex({ series: s, exec: p.month, stock: c.stock, win: o.win, planned: o.planned, lag: o.lag });
        if (pick.error) { errors.push("«" + c.name + "»: " + pick.error); continue; }
        for (const b of buckets) {
          const b0 = b.key === "x25" ? extra : base; if (!(b0 > 0)) continue;
          const q = b.qty * p.share, factor = pick.value / b0 - 1, amount = q * price * +c.w * factor * pay;
          rows.push({ comp: c.name, w: +c.w, month: p.month, days: p.days, bucket: b.label, qty: q, base: b0, used: pick.value, usedMonth: pick.month, usedLabel: pick.label, rule: pick.rule, factor, amount });
          total += amount;
        }
      }
    }
    if (errors.length) return { errors: [...new Set(errors)], warnings, rows: [], total: 0 };
    return { errors: [], warnings, rows, total, value: qty * price, beyond, wsum, pay };
  };

  // حاسبة سريعة بأرقام قياسية مكتوبة يدويًا
  F.quick = o => {
    const qty = +o.qty, price = +o.price, errors = [];
    if (!(qty > 0)) errors.push("الكمية لازم تكون أكبر من صفر");
    if (!(price > 0)) errors.push("سعر الوحدة لازم يكون أكبر من صفر");
    const comps = (o.comps || []).filter(c => c && +c.w > 0);
    if (!comps.length) errors.push("أضف مكوّنًا بوزن نسبي");
    const wsum = comps.reduce((t, c) => t + +c.w, 0);
    if (wsum > 1.000001) errors.push("مجموع الأوزان أكبر من 100%");
    comps.forEach(c => { if (!(+c.base > 0) || !(+c.exec > 0)) errors.push("«" + c.name + "»: اكتب رقم الأساس ورقم التنفيذ"); if (c.stock !== "" && c.stock != null && !(+c.stock > 0)) errors.push("«" + c.name + "»: رقم التشوين غير صحيح"); });
    if (errors.length) return { errors, rows: [], total: 0 };
    const rows = comps.map(c => { const st = +c.stock > 0 ? +c.stock : null, used = st ? Math.min(+c.exec, st) : +c.exec, factor = used / +c.base - 1;
      return { comp: c.name, w: +c.w, base: +c.base, exec: +c.exec, stock: st, used, from: st && st < +c.exec ? "التشوين" : "التنفيذ", factor, amount: qty * price * +c.w * factor }; });
    return { errors: [], rows, total: rows.reduce((t, r) => t + r.amount, 0), move: rows.reduce((t, r) => t + r.w * r.factor, 0), value: qty * price, wsum };
  };

  /* وعاء فروق الأسعار (طريقة الترحيل بمستخلص واحد) ومقارنتها بطريقة الوحدة الحسابية.
     rows: [{works: أعمال تراكمية بدون تشوين, stock: رصيد التشوين القائم, pd: صافي مستخلص الفروق}] */
  F.wallet = o => {
    const contract = +o.contract, advPct = o.advPct == null ? 0.25 : +o.advPct, rec = o.recoverPct == null ? 0.25 : +o.recoverPct;
    const errors = [];
    if (!(contract > 0)) errors.push("اكتب قيمة العقد");
    if (!(advPct >= 0 && advPct <= 1)) errors.push("نسبة الدفعة المقدمة غير صحيحة");
    const rows = (o.rows || []).filter(r => r && r.works !== "" && r.works != null);
    rows.forEach((r, i) => { if (!(+r.works >= 0)) errors.push("مستخلص " + (i + 1) + ": الأعمال غير صحيحة"); });
    if (errors.length) return { errors, rows: [] };
    const adv = contract * advPct; let recovered = 0, prevWorks = 0, prevTotal = 0, prevWallet = adv;
    const out = rows.map((r, i) => {
      const works = +r.works, stock = +(r.stock || 0), pd = +(r.pd || 0), cumTotal = works + stock, periodTotal = cumTotal - prevTotal;
      const recovery = Math.min(Math.max(0, periodTotal * rec), Math.max(0, adv - recovered)); recovered += recovery;
      const remaining = adv - recovered, walletEnd = remaining + stock, walletStart = i === 0 ? adv : prevWallet;
      const net = works - prevWorks, share = net <= 0 ? 0 : walletStart >= net ? 0 : (net - walletStart) / net;
      const row = { n: i + 1, works, stock, net, periodTotal, recovery, remaining, walletStart, walletEnd, share, pd, byWallet: pd * share, byUnit: pd * (1 - rec) * (1 - rec) };
      prevWorks = works; prevTotal = cumTotal; prevWallet = walletEnd; return row;
    });
    const sum = k => out.reduce((t, r) => t + r[k], 0);
    return { errors: [], adv, rows: out, totals: { pd: sum("pd"), byWallet: sum("byWallet"), byUnit: sum("byUnit") } };
  };

  F.fmt = (n, d = 2) => (isFinite(n) ? n : 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  F.parseNum = t => { const s = String(t ?? "").replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 1776).replace(/٫/g, ".").replace(/[٬,\s]/g, ""); return s === "" ? NaN : Number(s); };
  // لصق سلسلة أرقام: سطر لكل شهر "2022-11 253.4" أو "11/2022 253.4"
  F.parseSeries = text => { const values = {}, bad = [];
    String(text || "").split(/\n+/).forEach(line => { const t = line.replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632).trim(); if (!t) return;
      let m = t.match(/^(\d{4})[-/.](\d{1,2})\s*[,;\t ]\s*([\d.]+)/) || null, y, mo, v;
      if (m) { y = m[1]; mo = m[2]; v = m[3]; } else { m = t.match(/^(\d{1,2})[-/.](\d{4})\s*[,;\t ]\s*([\d.]+)/); if (m) { y = m[2]; mo = m[1]; v = m[3]; } }
      if (!m || +mo < 1 || +mo > 12 || !(+v > 0)) { bad.push(line); return; }
      values[y + "-" + String(+mo).padStart(2, "0")] = +v; });
    return { values, bad }; };

  if (typeof module !== "undefined" && module.exports) module.exports = F; else root.Furoq = F;
})(this);
