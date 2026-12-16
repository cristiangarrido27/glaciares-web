/* =====================================================================
   COTIZACIÓN COMPARTIDA — Glaciares Rent a Car
   =====================================================================
   Un solo motor de cálculo para /buscar y /reserva/adicionales, para que
   el cliente vea el MISMO total en cada paso.

   - Todo monto sale de config.js (tarifas confirmadas) o del backend.
   - El total es ESTIMADO: el monto definitivo lo fija el equipo al
     confirmar la disponibilidad (y el backend al generar el enlace de pago).
   - Tarifa por TEMPORADA: cada día se cobra según la temporada en que cae
     (config.js → TEMPORADAS y FLEET[].priceHigh).
   - Nunca acumula la promo por días (6×5) con el descuento por pago
     anticipado: calcula ambas y muestra la más conveniente para el cliente.
   - También guarda la cotización en el navegador (localStorage) para que
     el cliente pueda retomarla al volver de WhatsApp.
   ===================================================================== */
(function () {
  'use strict';
  var cfg = window.GLACIARES_CONFIG || {};
  var MS_DAY = 86400000;

  /* Idioma (2026-12-10): lo define <html lang> de cada página (/en/ y /pt/).
     Sin documento (función del servidor que envía el correo) es siempre 'es',
     así que los textos en español quedan exactamente iguales. */
  var LANG = (function () {
    try {
      var l = (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang || '').toLowerCase();
      return l.indexOf('en') === 0 ? 'en' : (l.indexOf('pt') === 0 ? 'pt' : 'es');
    } catch (e) { return 'es'; }
  })();
  function tr(es, en, pt) { return LANG === 'en' ? en : (LANG === 'pt' ? pt : es); }
  /* "1 día" / "3 días" en cada idioma */
  function nDays(n) { return n + ' ' + (n === 1 ? tr('día', 'day', 'dia') : tr('días', 'days', 'dias')); }

  function money(n) {
    var v = Math.round(n || 0);
    if (LANG === 'en') return 'CLP ' + v.toLocaleString('en-US');
    if (LANG === 'pt') return 'CLP ' + v.toLocaleString('pt-BR');
    return '$' + v.toLocaleString('es-CL');
  }

  /* Textos de los adicionales en inglés y portugués. Se reconocen por su nombre
     en español (igual que en /reserva/adicionales), así sirven tanto para el
     catálogo del servidor como para el de respaldo de config.js. Los precios no
     van en estos textos: la página los muestra aparte con el monto vigente. */
  var EXTRA_TEXTS = [
    { key: 'silla', en: { name: 'Child seat', description: 'For children from 2 to 18 kg. Subject to availability.', conditions: 'The seat is delivered and collected together with the vehicle. Subject to actual availability when we confirm your booking.' },
                    pt: { name: 'Cadeirinha infantil', description: 'Para crianças de 2 a 18 kg. Sujeita a disponibilidade.', conditions: 'A cadeirinha é entregue e retirada junto com o veículo. Sujeita à disponibilidade real no momento da confirmação.' } },
    { key: 'deducible', en: { name: 'Reduced deductible', description: 'Lowers your standard deductible (minor damage and collisions where you are not at fault) to 5 UF, underbody included. For rentals within Chile, the security deposit drops to CLP 290,000.', conditions: 'Rollover, collisions where the renter is at fault, theft and total loss keep the 25 UF + VAT deductible. For trips to Argentina the security deposit is CLP 700,000, even with this protection. Purchased at the start of the rental and charged for every rental day. Not eligible for offers or the early booking discount. The UF is a Chilean inflation-indexed unit of account.' },
                        pt: { name: 'Franquia reduzida', description: 'Reduz para 5 UF a franquia geral (danos menores e colisão sem culpa sua), incluindo a parte inferior. Em aluguéis dentro do Chile, a caução cai para CLP 290.000.', conditions: 'Capotamento, colisão com culpa do locatário, roubo e perda total mantêm a franquia de 25 UF + IVA. Em viagens à Argentina a caução é de CLP 700.000, mesmo com esta proteção. Contratada no início do aluguel e cobrada por todos os dias. Não tem desconto de promoções nem de reserva antecipada. A UF é uma unidade de conta chilena reajustada pela inflação.' } },
    { key: 'cristales', en: { name: 'Glass protection', description: 'Covers total loss, chips or cracks of the windshield, rear window and mirrors.', conditions: 'Purchased at the start of the rental. Not eligible for the early booking discount.' },
                        pt: { name: 'Proteção de vidros', description: 'Cobre perda total, trincas ou lascas do para-brisa, vidro traseiro e espelhos.', conditions: 'Contratada no início do aluguel. Não tem desconto por reserva antecipada.' } },
    { key: 'neum', en: { name: 'Tire protection', description: 'Covers total loss or blowouts of the tires.', conditions: 'Does not cover punctures, front suspension or shock absorbers. Purchased at the start of the rental. Not eligible for the early booking discount.' },
                   pt: { name: 'Proteção de pneus', description: 'Cobre perda total ou estouro dos pneus.', conditions: 'Não cobre furos, suspensão dianteira nem amortecedores. Contratada no início do aluguel. Não tem desconto por reserva antecipada.' } },
    { key: 'conductor adicional', en: { name: 'Additional driver', description: 'Allows a second person to drive the vehicle during the rental.', conditions: '' },
                                  pt: { name: 'Motorista adicional', description: 'Autoriza uma segunda pessoa a dirigir o veículo durante o aluguel.', conditions: '' } },
    { key: 'fuera de horario', en: { name: 'After-hours pick-up or drop-off', description: 'Pick-up or return of the vehicle outside our regular opening hours.', conditions: '' },
                               pt: { name: 'Retirada ou devolução fora do horário', description: 'Retirada ou devolução do veículo fora do horário normal de atendimento.', conditions: '' } },
    { key: 'argentina', en: { name: 'Argentina travel permit', description: 'One-time fee per booking, with prior authorization and advance notice.', conditions: '' },
                        pt: { name: 'Permissão para viagem à Argentina', description: 'Valor único por reserva, mediante autorização prévia e com antecedência.', conditions: '' } },
  ];
  /* { name, description, conditions } del adicional en el idioma de la página. */
  function extraText(def) {
    def = def || {};
    var base = { name: def.name || '', description: def.description || '', conditions: def.conditions || '' };
    if (LANG === 'es') return base;
    var n = String(def.name || '').toLowerCase();
    var hit = EXTRA_TEXTS.filter(function (x) { return n.indexOf(x.key) !== -1 || (x.key === 'argentina' && def.isArgentinaPermit); })[0];
    if (!hit) return base;
    var t = hit[LANG];
    return { name: t.name, description: t.description, conditions: def.conditions ? (t.conditions || '') : '' };
  }

  /* Fecha local (America/Punta_Arenas en el navegador del cliente). Antes se
     usaba toISOString(), que entrega la fecha UTC: después de las 21:00 en
     Chile "hoy" pasaba a ser mañana y el calendario bloqueaba el día actual. */
  function localISO(d) {
    d = d || new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }
  function addDaysISO(iso, n) {
    var p = String(iso).split('-').map(Number);
    var d = new Date(p[0], p[1] - 1, p[2] + n);
    return localISO(d);
  }

  /* Días de arriendo: períodos de 24 h con 1 h de tolerancia (condiciones.html).
     10/11 10:00 → 14/11 10:00 = 4 días · 14/11 10:45 = 4 días · 14/11 12:00 = 5 días. */
  function rentalDays(dFrom, tFrom, dTo, tTo) {
    if (!dFrom || !dTo) return 0;
    var start = new Date(dFrom + 'T' + (tFrom || '00:00') + ':00');
    var end = new Date(dTo + 'T' + (tTo || '00:00') + ':00');
    if (isNaN(start) || isNaN(end)) return 0;
    var diffMin = (end - start) / 60000;
    if (diffMin <= 0) return 0;
    var tol = typeof cfg.RETURN_TOLERANCE_MINUTES === 'number' ? cfg.RETURN_TOLERANCE_MINUTES : 60;
    return Math.max(1, Math.ceil((diffMin - tol) / 1440));
  }

  function daysAhead(pickUpDate, today) {
    var t = String(today || localISO()).split('-').map(Number);
    var p = String(pickUpDate).split('-').map(Number);
    return Math.round((new Date(p[0], p[1] - 1, p[2]) - new Date(t[0], t[1] - 1, t[2])) / MS_DAY);
  }

  var PLACE_ALIASES = { agencia: 'agency_punta_arenas', aeropuerto: 'punta_arenas_airport', hotel: 'hotel_punta_arenas', otro: 'custom_location' };
  function normPlace(id) { return PLACE_ALIASES[id] || id; }

  function airport(pickUpPlace, dropOffPlace) {
    var p = normPlace(pickUpPlace) === 'punta_arenas_airport';
    var d = normPlace(dropOffPlace) === 'punta_arenas_airport';
    var leg = cfg.AIRPORT_FEE_LEG || 20000;
    var rt = cfg.AIRPORT_FEE_ROUNDTRIP || 40000;
    if (p && d) return { type: 'airport_roundtrip', amount: rt, label: tr('Servicio en aeropuerto (retiro y devolución)', 'Airport service (pick-up and drop-off)', 'Serviço no aeroporto (retirada e devolução)') };
    if (p) return { type: 'airport_pickup_only', amount: leg, label: tr('Servicio en aeropuerto (retiro)', 'Airport service (pick-up)', 'Serviço no aeroporto (retirada)') };
    if (d) return { type: 'airport_dropoff_only', amount: leg, label: tr('Servicio en aeropuerto (devolución)', 'Airport service (drop-off)', 'Serviço no aeroporto (devolução)') };
    return { type: 'no_airport_service', amount: 0, label: null };
  }

  /* Costo de un adicional, con la misma regla del backend (verificada contra
     POST /api/quote el 2026-10-03): por día × días (con tope por unidad si
     tiene cap), o único; si el precio es "+ IVA" se suma el 19 %. */
  /* ¿El adicional aplica a este vehículo? (sin lista = toda la flota) */
  function extraFits(def, vehicleId) {
    var list = def && def.compatibleVehicles;
    return !Array.isArray(list) || !list.length || list.map(Number).indexOf(Number(vehicleId)) !== -1;
  }
  function extraLine(def, qty, days) {
    var vatRate = typeof cfg.VAT_RATE === 'number' ? cfg.VAT_RATE : 0.19;
    var type = def.chargeType || def.unit;
    var perUnit = type === 'day' ? def.price * days : def.price;
    if (def.cap) perUnit = Math.min(perUnit, def.cap);
    var net = perUnit * qty;
    var vat = def.vatIncluded === false ? Math.round(net * vatRate) : 0;
    return { id: def.id, name: extraText(def).name, nameEs: def.name, qty: qty, net: net, vat: vat, cost: net + vat, perDay: type === 'day' };
  }

  /* ---------------- Temporadas ---------------- */
  function highRanges() { return ((cfg.TEMPORADAS || {}).ALTA) || []; }
  function isHighSeason(iso) {
    return highRanges().some(function (r) { return iso >= r.desde && iso <= r.hasta; });
  }
  var MONTHS = {
    en: ['January','February','March','April','May','June','July','August','September','October','November','December'],
    pt: ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'],
  };
  function dayMonth(iso) {
    var p = String(iso).split('-').map(Number);
    return LANG === 'en' ? MONTHS.en[p[1] - 1] + ' ' + p[2] : p[2] + ' de ' + MONTHS.pt[p[1] - 1];
  }
  function seasonText() {
    var r = highRanges().filter(function (x) { return x.hasta >= localISO(); })[0] || highRanges()[0];
    if (!r) return '';
    if (LANG !== 'es') return dayMonth(r.desde) + tr('', ' to ', ' a ') + dayMonth(r.hasta);
    return r.texto || (r.desde + ' al ' + r.hasta);
  }
  function dayRate(v, iso) {
    return isHighSeason(iso) && v.priceHigh ? v.priceHigh : v.price;
  }
  /* Desglose del arriendo por temporada: un tramo por cada tarifa usada. */
  function rentalBreakdown(v, pickUpDate, days) {
    var lowDays = 0, highDays = 0, base = 0, minRate = Infinity;
    for (var i = 0; i < days; i++) {
      var iso = addDaysISO(pickUpDate, i);
      var high = isHighSeason(iso) && !!v.priceHigh;
      var rate = high ? v.priceHigh : v.price;
      if (high) highDays++; else lowDays++;
      base += rate;
      if (rate < minRate) minRate = rate;
    }
    var segs = [];
    if (lowDays) segs.push({ season: 'baja', label: tr('Temporada baja', 'Low season', 'Baixa temporada'), days: lowDays, rate: v.price, amount: lowDays * v.price });
    if (highDays) segs.push({ season: 'alta', label: tr('Temporada alta', 'High season', 'Alta temporada'), days: highDays, rate: v.priceHigh, amount: highDays * v.priceHigh });
    if (segs.length > 1 && isHighSeason(pickUpDate)) segs.reverse(); // en el orden del viaje
    return { base: base, lowDays: lowDays, highDays: highDays, segments: segs,
      minRate: minRate === Infinity ? v.price : minRate,
      avg: days ? Math.round(base / days) : v.price };
  }

  /* Promoción por días (6×5). Antes 4×3; la clave PROMO_4X3 quedó desactivada. */
  function promoCfg() { return cfg.PROMO_DIAS || cfg.PROMO_4X3 || {}; }
  function promoName() {
    var n = promoCfg().nombre || 'Promo 6×5';
    if (LANG === 'en') return n.replace(/^Promo(ci[oó]n)?\s*/i, '') + ' offer';
    if (LANG === 'pt') return n.replace(/^Promo(ci[oó]n)?\s*/i, 'Promoção ');
    return n;
  }
  function promoDaysInfo(days, pricePerDay, pickUpDate, today) {
    var p = promoCfg();
    var out = { eligible: false, savings: 0, freeDays: 0, reason: '' };
    if (!p.activa) { out.reason = 'inactiva'; return out; }
    var min = p.diasMinimos || 6;
    if (days < min) { out.reason = 'dias'; return out; }
    if (p.validaHasta) {
      var ref = p.vigenciaSegun === 'reserva' ? (today || localISO()) : pickUpDate;
      if (ref > p.validaHasta) { out.reason = 'vigencia'; return out; }
    }
    if ((p.viajeDesde && pickUpDate < p.viajeDesde) || (p.viajeHasta && pickUpDate > p.viajeHasta)) { out.reason = 'periodo'; return out; }
    var free = (p.diasGratis || 1) * (p.repetir ? Math.floor(days / min) : 1);
    out.eligible = true; out.freeDays = free; out.savings = free * pricePerDay;
    return out;
  }
  var promo4x3Info = promoDaysInfo; // nombre anterior (compatibilidad)

  function earlyInfo(days, base, pickUpDate, today, backendPct) {
    var e = cfg.EARLY_BOOKING || {};
    // Reglas del sitio (confirmadas por el dueño): siempre se exigen, aunque el
    // backend todavía tenga otra anticipación configurada.
    var ok = daysAhead(pickUpDate, today) >= (e.minDaysAhead || 0) && days >= (e.minRentalDays || 1);
    // Manda el porcentaje publicado en config.js (5 %). El del servidor solo se
    // usa si config.js no define uno.
    var pct = !ok ? 0 : (typeof e.pct === 'number' ? e.pct : (typeof backendPct === 'number' ? backendPct : 0));
    return { eligible: pct > 0, pct: pct, savings: pct > 0 ? Math.round(base * pct / 100) : 0 };
  }

  /* -------------------------------------------------------------------
     compute(input) → desglose completo.
     input: { vehicle:{id,name,price,deposit}, pickUpDate, pickUpTime,
              dropOffDate, dropOffTime, pickUpPlace, dropOffPlace,
              argentina:'si'|'no', extras:[{id,qty}], catalog:[...],
              backendDiscountPct?: number, today?: 'YYYY-MM-DD' }
     ------------------------------------------------------------------- */
  function compute(input) {
    var v = input.vehicle;
    var days = rentalDays(input.pickUpDate, input.pickUpTime, input.dropOffDate, input.dropOffTime);
    var season = rentalBreakdown(v, input.pickUpDate, days);
    var base = season.base;
    var air = airport(input.pickUpPlace, input.dropOffPlace);
    var catalog = input.catalog || cfg.EXTRAS_FALLBACK || [];
    var lines = [];
    var reduced = null; // garantía menor por un adicional contratado (Deducible reducido)
    (input.extras || []).forEach(function (sel) {
      var def = catalog.find(function (c) { return c.id === sel.id; });
      if (!def || !(sel.qty > 0) || !extraFits(def, v.id)) return;
      lines.push(extraLine(def, sel.qty, days));
      if (def.guarantee > 0) reduced = reduced === null ? def.guarantee : Math.min(reduced, def.guarantee);
    });
    if (input.argentina === 'si') {
      var arg = catalog.find(function (c) { return c.isArgentinaPermit; });
      if (arg && !lines.some(function (l) { return l.id === arg.id; })) lines.push(extraLine(arg, 1, days));
    }
    var extrasTotal = lines.reduce(function (s, l) { return s + l.cost; }, 0);
    var normal = base + air.amount + extrasTotal;

    // El día gratis se descuenta a la tarifa más baja del arriendo.
    var p4 = promoDaysInfo(days, season.minRate, input.pickUpDate, input.today);
    var early = earlyInfo(days, base, input.pickUpDate, input.today, input.backendDiscountPct);

    // Promo que se aplica al total principal: la 6×5 (vale con abono o pago total).
    // El descuento por pago anticipado exige pagar el 100 % por adelantado, así que
    // se ofrece como alternativa solo si ahorra MÁS que la 6×5. Nunca se suman.
    var applied = null;
    if (p4.eligible) applied = { kind: 'promoDias', savings: p4.savings, label: promoName() + ' (' + (LANG === 'es' ? p4.freeDays + ' día' + (p4.freeDays > 1 ? 's' : '') + ' sin costo' : nDays(p4.freeDays) + tr('', ' free', ' grátis')) + ')' };
    var total = normal - (applied ? applied.savings : 0);
    var prepay = null;
    if (early.eligible && early.savings > (applied ? applied.savings : 0)) {
      prepay = { pct: early.pct, savings: early.savings, total: normal - early.savings,
        extraSavings: early.savings - (applied ? applied.savings : 0) };
    }
    var deposit = Math.min(dayRate(v, input.pickUpDate), total); // abono = 1 día de arriendo (tarifa del día de retiro)
    var guarantee = input.argentina === 'si' ? (cfg.ARGENTINA_GUARANTEE || 700000) : (v.deposit || cfg.MIN_DEPOSIT || 590000);
    var useReduced = input.argentina !== 'si' && reduced !== null && reduced < guarantee;
    if (useReduced) guarantee = reduced;

    return {
      days: days, pricePerDay: season.avg, season: season, base: base, airport: air, extras: lines,
      extrasTotal: extrasTotal, normal: normal, promo4x3: p4, early: early,
      applied: applied, total: total, prepay: prepay,
      deposit: deposit, balance: total - deposit, guarantee: guarantee,
      argentinaGuarantee: input.argentina === 'si', reducedGuarantee: useReduced,
    };
  }

  /* ---------------- Cotización guardada (retomar) ----------------
     Formato en localStorage (clave `glaciares_cotizacion`):
       { vehicleId, vehicleName, state, extras, flight, total, summaryDates,
         resumeUrl, sig, savedAt,
         quotes: { [firma]: { code, requestCode, registered, createdAt, total,
                              waOpenedAt, emailSentTo:[...], tracked:{...} } } }
     `quotes` guarda el código de CADA combinación (vehículo + fechas + lugares
     + adicionales). Si el cliente quita un adicional y lo vuelve a poner, o
     vuelve desde WhatsApp, o recarga, se reutiliza el mismo código: nunca se
     crea otro registro ni se repiten los eventos de medición. */
  var DRAFT_KEY = 'glaciares_cotizacion';
  var MAX_QUOTES = 8;
  function migrateDraft(d) {
    if (!d) return d;
    if (!d.quotes) d.quotes = {};
    // Versión anterior (oct 2026): quoteCode/requestCode/sentAt sueltos.
    if (d.sig && (d.quoteCode || d.requestCode) && !d.quotes[d.sig]) {
      d.quotes[d.sig] = {
        code: d.requestCode || d.quoteCode, requestCode: d.requestCode || null,
        registered: !!d.requestCode, createdAt: d.sentAt || d.savedAt || Date.now(),
        total: d.total, waOpenedAt: d.sentAt || null, emailSentTo: [],
        tracked: { generada: true, whatsapp: !!d.sentAt, email: [] },
      };
    }
    delete d.quoteCode; delete d.requestCode; delete d.sentAt;
    return d;
  }
  function saveDraft(d) {
    try {
      d.savedAt = Date.now();
      var keys = Object.keys(d.quotes || {});
      if (keys.length > MAX_QUOTES) {
        keys.sort(function (a, b) { return (d.quotes[a].createdAt || 0) - (d.quotes[b].createdAt || 0); })
          .slice(0, keys.length - MAX_QUOTES).forEach(function (k) { if (k !== d.sig) delete d.quotes[k]; });
      }
      localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch (e) { /* sin almacenamiento */ }
  }
  function loadDraft() {
    try {
      var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (!d || !d.state || !d.state.pickUpDate) return null;
      if (d.state.pickUpDate < localISO()) return null; // ya pasó la fecha de retiro
      if (Date.now() - (d.savedAt || 0) > 30 * MS_DAY) return null;
      return migrateDraft(d);
    } catch (e) { return null; }
  }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (e) {} }
  /* Cotización (con código) de la combinación actual, o null si aún no se generó. */
  function currentQuote(d) { return d && d.quotes && d.sig ? (d.quotes[d.sig] || null) : null; }

  /* ---------------- Textos compartidos (página, WhatsApp, correo) ----------------
     Se usan en el navegador y también en la función del servidor que envía el
     correo, para que el cliente vea exactamente los mismos datos en todas partes. */
  var PLACE_LABELS = {
    agency_punta_arenas: tr('Agencia en Punta Arenas (ciudad)', 'Our office in Punta Arenas (city)', 'Escritório em Punta Arenas (cidade)'),
    punta_arenas_airport: tr('Aeropuerto Presidente Carlos Ibáñez del Campo', 'Presidente Carlos Ibáñez del Campo Airport', 'Aeroporto Presidente Carlos Ibáñez del Campo'),
    hotel_punta_arenas: tr('Hotel o alojamiento en Punta Arenas (sujeto a confirmación)', 'Hotel or accommodation in Punta Arenas (subject to confirmation)', 'Hotel ou hospedagem em Punta Arenas (sujeito a confirmação)'),
    custom_location: tr('Otro lugar (sujeto a evaluación)', 'Other place (subject to approval)', 'Outro local (sujeito a avaliação)'),
  };
  var PLACE_SHORT = {
    agency_punta_arenas: tr('Agencia (Punta Arenas)', 'Office (Punta Arenas)', 'Escritório (Punta Arenas)'),
    punta_arenas_airport: tr('Aeropuerto de Punta Arenas', 'Punta Arenas Airport', 'Aeroporto de Punta Arenas'),
    hotel_punta_arenas: tr('Hotel en Punta Arenas', 'Hotel in Punta Arenas', 'Hotel em Punta Arenas'),
    custom_location: tr('Otro lugar', 'Other place', 'Outro local'),
  };
  function placeLabel(id, other, short) {
    var n = normPlace(id);
    if (n === 'custom_location') return other ? String(other) : (short ? tr('Otro lugar', 'Other place', 'Outro local') : tr('Otro lugar (sin especificar)', 'Other place (not specified)', 'Outro local (não informado)'));
    return (short ? PLACE_SHORT[n] : PLACE_LABELS[n]) || String(id || '');
  }
  function destinationLabel(st) {
    if (!st || !st.destination) return '';
    if (st.destination === 'otro') return st.destinationOther || tr('Otro destino', 'Other destination', 'Outro destino');
    var found = (cfg.DESTINATIONS || []).find(function (x) { return x.id === st.destination; });
    return found ? found.label : st.destination;
  }
  /* "20/10/2026 a las 09:00" */
  function fechaHora(dateStr, timeStr) {
    var p = String(dateStr || '').split('-');
    var f = p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(dateStr || '');
    return f + (timeStr ? tr(' a las ', ' at ', ' às ') + timeStr : '');
  }
  function isArgentinaLine(line, catalog) {
    var def = (catalog || cfg.EXTRAS_FALLBACK || []).find(function (c) { return c.id === line.id; });
    return def ? !!def.isArgentinaPermit : /argentina/i.test(line.name || '');
  }
  /* Adicionales elegidos por el cliente (sin el permiso de Argentina, que se informa aparte). */
  function extrasNames(c, catalog) {
    return c.extras.filter(function (l) { return !isArgentinaLine(l, catalog); })
      .map(function (l) { return l.name + (l.qty > 1 ? ' ×' + l.qty : ''); });
  }
  /* ¿Se informan los lugares en el mensaje corto? Solo si son distintos entre sí
     o si alguno es el aeropuerto o un hotel. */
  function placesWorthMentioning(st) {
    var p = normPlace(st.pickUpPlace), d = normPlace(st.dropOffPlace);
    var special = { punta_arenas_airport: 1, hotel_punta_arenas: 1 };
    return p !== d || !!special[p] || !!special[d] || p === 'custom_location';
  }

  /* Mensaje BREVE de WhatsApp. Sin conceptos vacíos, sin garantía, sin abonos ni
     totales repetidos: ese detalle queda en la página y en el correo.
     q = { vehicleName, state, catalog? } · c = compute(...) · code = código */
  function whatsappMessage(q, c, code) {
    var st = q.state || {};
    var lines = [tr('Hola, quiero confirmar disponibilidad:', "Hi, I'd like to confirm availability:", 'Olá, quero confirmar a disponibilidade:')];
    if (code) lines.push(tr('Cotización: ', 'Quote: ', 'Orçamento: ') + code);
    lines.push(tr('Vehículo: ', 'Car: ', 'Veículo: ') + q.vehicleName);
    lines.push(tr('Retiro: ', 'Pick-up: ', 'Retirada: ') + fechaHora(st.pickUpDate, st.pickUpTime));
    lines.push(tr('Devolución: ', 'Drop-off: ', 'Devolução: ') + fechaHora(st.dropOffDate, st.dropOffTime));
    if (placesWorthMentioning(st)) {
      lines.push(tr('Lugar de retiro: ', 'Pick-up place: ', 'Local de retirada: ') + placeLabel(st.pickUpPlace, '', true));
      lines.push(tr('Lugar de devolución: ', 'Drop-off place: ', 'Local de devolução: ') + placeLabel(st.dropOffPlace, st.dropOffOther, true));
    }
    if (st.argentina === 'si') lines.push(tr('Viaje a Argentina: sí', 'Trip to Argentina: yes', 'Viagem à Argentina: sim'));
    var ex = extrasNames(c, q.catalog);
    if (ex.length) lines.push(tr('Adicionales: ', 'Extras: ', 'Adicionais: ') + ex.join(', '));
    lines.push(tr('Tarifa: ', 'Rate: ', 'Tarifa: ') + rateText(c));
    lines.push(tr('Total estimado: ', 'Estimated total: ', 'Total estimado: ') + money(c.total));
    lines.push(tr('¿Está disponible?', 'Is it available?', 'Está disponível?'));
    return lines.join('\n');
  }

  var PENDING_NOTICE = tr('Esta cotización está pendiente de confirmación. El vehículo queda reservado solamente después de que Glaciares Rent a Car confirme la disponibilidad y se pague el abono o el total correspondiente.',
    'This quote is pending confirmation. The vehicle is only reserved after Glaciares Rent a Car confirms availability and the deposit or the full amount has been paid.',
    'Este orçamento está pendente de confirmação. O veículo só fica reservado depois que a Glaciares Rent a Car confirmar a disponibilidade e o sinal ou o valor total for pago.');

  /* Detalle completo como filas [etiqueta, valor] (correo y "Copiar cotización"). */
  function detailRows(q, c, code) {
    var st = q.state || {};
    var rows = [];
    if (code) rows.push([tr('Código de cotización', 'Quote code', 'Código do orçamento'), code]);
    rows.push([tr('Vehículo', 'Car', 'Veículo'), q.vehicleName]);
    rows.push([tr('Retiro', 'Pick-up', 'Retirada'), fechaHora(st.pickUpDate, st.pickUpTime) + ' · ' + placeLabel(st.pickUpPlace)]);
    rows.push([tr('Devolución', 'Drop-off', 'Devolução'), fechaHora(st.dropOffDate, st.dropOffTime) + ' · ' + placeLabel(st.dropOffPlace, st.dropOffOther)]);
    rows.push([tr('Duración', 'Duration', 'Duração'), LANG === 'es' ? c.days + ' día' + (c.days > 1 ? 's' : '') : nDays(c.days)]);
    if (st.passengers) rows.push([tr('Pasajeros', 'Passengers', 'Passageiros'), String(st.passengers)]);
    var dest = destinationLabel(st);
    if (dest) rows.push([tr('Destino', 'Destination', 'Destino'), dest]);
    if (st.argentina === 'si') rows.push([tr('Viaje a Argentina', 'Trip to Argentina', 'Viagem à Argentina'), tr('Sí', 'Yes', 'Sim')]);
    return rows;
  }
  /* Desglose de precio como filas [concepto, monto, nota?]. */
  function priceRows(c) {
    var rows = rentalRows(c);
    if (c.applied) rows.push([c.applied.label, '−' + money(c.applied.savings)]);
    if (c.airport.amount > 0) rows.push([c.airport.label, money(c.airport.amount)]);
    c.extras.forEach(function (e) {
      rows.push([e.name + (e.qty > 1 ? ' ×' + e.qty : '') + (e.perDay ? ' (' + (LANG === 'es' ? c.days + ' día' + (c.days > 1 ? 's' : '') : nDays(c.days)) + ')' : ''),
        money(e.cost), e.vat > 0 ? tr('Neto ', 'Net ', 'Líquido ') + money(e.net) + tr(' + IVA ', ' + VAT ', ' + IVA ') + money(e.vat) : '']);
    });
    return rows;
  }
  /* Filas del arriendo: una por temporada usada, indicando la temporada alta. */
  function rentalRows(c) {
    var segs = (c.season && c.season.segments) || [];
    if (LANG !== 'es') {
      if (!segs.length) return [[tr('', 'Rental: ', 'Aluguel: ') + nDays(c.days) + ' × ' + money(c.pricePerDay), money(c.base)]];
      return segs.map(function (sg) {
        var lbl = tr('', 'Rental, ', 'Aluguel, ') + sg.label.toLowerCase() + ': ' + nDays(sg.days) + ' × ' + money(sg.rate);
        var note = sg.season === 'alta' && seasonText() ? tr('', 'High season: ', 'Alta temporada: ') + seasonText() : '';
        return [lbl, money(sg.amount), note];
      });
    }
    if (!segs.length) return [['Arriendo: ' + c.days + ' día' + (c.days > 1 ? 's' : '') + ' × ' + money(c.pricePerDay), money(c.base)]];
    return segs.map(function (sg) {
      var lbl = 'Arriendo ' + sg.label.toLowerCase() + ': ' + sg.days + ' día' + (sg.days > 1 ? 's' : '') + ' × ' + money(sg.rate);
      var note = sg.season === 'alta' && seasonText() ? 'Temporada alta: ' + seasonText() : '';
      return [lbl, money(sg.amount), note];
    });
  }
  /* Texto corto de la tarifa: "$57.000/día (temporada alta)" o mixto. */
  function rateText(c) {
    var segs = (c.season && c.season.segments) || [];
    var perDay = tr('/día', '/day', '/dia');
    if (segs.length === 1) return money(segs[0].rate) + perDay + (segs[0].season === 'alta' ? tr(' (temporada alta)', ' (high season)', ' (alta temporada)') : '');
    if (segs.length > 1) return segs.map(function (sg) { return (LANG === 'es' ? sg.days + ' día' + (sg.days > 1 ? 's' : '') : nDays(sg.days)) + ' × ' + money(sg.rate) + (sg.season === 'alta' ? tr(' (alta)', ' (high)', ' (alta)') : tr(' (baja)', ' (low)', ' (baixa)')); }).join(' + ');
    return money(c.pricePerDay) + perDay;
  }
  function promoText(c) {
    return c.applied ? c.applied.label + ': −' + money(c.applied.savings) : tr('Ninguna', 'None', 'Nenhuma');
  }
  function guaranteeText(c) {
    return money(c.guarantee) + tr(' con tarjeta de crédito', ' on a credit card', ' no cartão de crédito') + (c.argentinaGuarantee ? tr(' (viaje a Argentina)', ' (trip to Argentina)', ' (viagem à Argentina)') : '') + (c.reducedGuarantee ? tr(' (con deducible reducido)', ' (with reduced deductible)', ' (com franquia reduzida)') : '') +
      tr('. No es un pago del arriendo, no se cobra al reservar y se libera al recibir el vehículo conforme.',
         '. It is not a rental payment, it is not charged when you book and it is released once the vehicle is returned and checked.',
         '. Não é um pagamento do aluguel, não é cobrada ao reservar e é liberada quando o veículo é devolvido e vistoriado.');
  }

  /* Texto plano completo (botón "Copiar cotización" y versión de texto del correo). */
  function quoteText(q, c, code) {
    var out = [tr('Cotización Glaciares Rent a Car', 'Glaciares Rent a Car quote', 'Orçamento Glaciares Rent a Car'), ''];
    detailRows(q, c, code).forEach(function (r) { out.push(r[0] + ': ' + r[1]); });
    var ex = extrasNames(c, q.catalog);
    out.push(tr('Servicios adicionales: ', 'Extras: ', 'Serviços adicionais: ') + (ex.length ? ex.join(', ') : tr('ninguno', 'none', 'nenhum')));
    out.push('');
    priceRows(c).forEach(function (r) { out.push(r[0] + ': ' + r[1] + (r[2] ? ' (' + r[2] + ')' : '')); });
    out.push(tr('Promoción aplicada: ', 'Offer applied: ', 'Promoção aplicada: ') + promoText(c));
    out.push(tr('TOTAL ESTIMADO (IVA incluido): ', 'ESTIMATED TOTAL (VAT included): ', 'TOTAL ESTIMADO (IVA incluído): ') + money(c.total));
    out.push(tr('Abono necesario para reservar: ', 'Deposit required to book: ', 'Sinal necessário para reservar: ') + money(c.deposit));
    out.push(tr('Saldo pendiente (al retirar): ', 'Balance due (at pick-up): ', 'Saldo pendente (na retirada): ') + money(c.balance));
    if (c.prepay) out.push(tr('Alternativa pagando el 100 % por adelantado (−', 'Alternative paying 100% in advance (−', 'Alternativa pagando 100% antecipado (−') + c.prepay.pct + tr('% en el arriendo): ', '% on the rental): ', '% no aluguel): ') + money(c.prepay.total));
    out.push(tr('Garantía (informativa, aparte del precio): ', 'Security deposit (for information, not part of the price): ', 'Caução (informativa, à parte do preço): ') + guaranteeText(c));
    out.push('');
    out.push(PENDING_NOTICE);
    return out.join('\n');
  }

  /* Firma de la cotización: si el cliente vuelve a pulsar el botón con la
     misma cotización, se reutiliza el código y NO se vuelve a medir la
     conversión ni a crear otra solicitud en el panel. */
  function signature(d) {
    var s = d.state || {};
    return [d.vehicleId, s.pickUpDate, s.pickUpTime, s.dropOffDate, s.dropOffTime, s.pickUpPlace, s.dropOffPlace, s.argentina,
      JSON.stringify((d.extras || []).slice().sort(function (a, b) { return a.id - b.id; }))].join('|');
  }

  /* Banner "Tienes una cotización guardada" para la portada y /buscar. */
  function renderResumeBanner(opts) {
    opts = opts || {};
    var d = loadDraft();
    if (!d || !d.resumeUrl) return;
    var q = currentQuote(d);
    var code = q ? q.code : '';
    var line = [d.vehicleName || '', d.summaryDates || '', money(q && q.total ? q.total : d.total)].filter(Boolean).join(' · ');
    var host = document.createElement('div');
    host.className = 'gq-resume';
    host.setAttribute('role', 'region');
    host.setAttribute('aria-label', tr('Cotización guardada', 'Saved quote', 'Orçamento salvo'));
    host.innerHTML =
      '<div class="gq-resume-in"><div><strong>' + tr('Tienes una cotización guardada', 'You have a saved quote', 'Você tem um orçamento salvo') + '</strong>' +
      (code ? '<span>' + tr('Código: ', 'Code: ', 'Código: ') + '<b>' + escapeHtml(code) + '</b></span>' : '') +
      '<span>' + escapeHtml(line) + '</span>' +
      '<span class="gq-resume-st">' + tr('Estado: Pendiente de envío o confirmación', 'Status: not sent or not confirmed yet', 'Situação: pendente de envio ou confirmação') + '</span></div>' +
      '<div class="gq-resume-actions"><a class="gq-resume-go" href="' + escapeHtml(d.resumeUrl) + '">' + tr('Retomar cotización', 'Resume quote', 'Retomar orçamento') + '</a>' +
      '<button type="button" class="gq-resume-x" aria-label="' + tr('Descartar cotización guardada', 'Discard saved quote', 'Descartar orçamento salvo') + '">✕</button></div></div>';
    var css = document.createElement('style');
    css.textContent = '.gq-resume{position:relative;z-index:40;background:#eff9ff;border-bottom:1px solid #bfe9f7;margin-top:' + (opts.offsetTop || 68) + 'px}' +
      '.gq-resume-in{max-width:1180px;margin:0 auto;padding:10px 20px;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;font-size:13px;color:#0A2540}' +
      '.gq-resume-in span{display:block;color:#475569;font-size:12.5px;margin-top:2px}' +
      '.gq-resume-in .gq-resume-st{color:#92400e;font-weight:700}' +
      '.gq-resume-actions{display:flex;gap:8px;align-items:center}' +
      '.gq-resume-go{background:#0A2540;color:#fff;font-weight:700;padding:10px 14px;border-radius:10px;min-height:44px;display:inline-flex;align-items:center}' +
      '.gq-resume-x{width:44px;height:44px;border-radius:10px;color:#475569;font-size:16px}';
    document.head.appendChild(css);
    var anchor = opts.insertBefore || document.querySelector('main') || document.body.firstChild;
    anchor.parentNode.insertBefore(host, anchor);
    host.querySelector('.gq-resume-x').addEventListener('click', function () { clearDraft(); host.remove(); });
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }

  window.GlaciaresCotizacion = {
    money: money, localISO: localISO, addDaysISO: addDaysISO, rentalDays: rentalDays,
    daysAhead: daysAhead, airport: airport, extraLine: extraLine, extraFits: extraFits, compute: compute,
    promo4x3Info: promo4x3Info, promoDaysInfo: promoDaysInfo, promoName: promoName, promoCfg: promoCfg,
    isHighSeason: isHighSeason, seasonText: seasonText, dayRate: dayRate,
    rentalBreakdown: rentalBreakdown, rentalRows: rentalRows, rateText: rateText,
    saveDraft: saveDraft, loadDraft: loadDraft,
    clearDraft: clearDraft, signature: signature, renderResumeBanner: renderResumeBanner,
    escapeHtml: escapeHtml, currentQuote: currentQuote, placeLabel: placeLabel,
    destinationLabel: destinationLabel, fechaHora: fechaHora, extrasNames: extrasNames,
    whatsappMessage: whatsappMessage, quoteText: quoteText, detailRows: detailRows,
    priceRows: priceRows, promoText: promoText, guaranteeText: guaranteeText,
    PENDING_NOTICE: PENDING_NOTICE,
    lang: LANG, tr: tr, nDays: nDays, extraText: extraText,
  };
})();
