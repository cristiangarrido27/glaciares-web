/* =====================================================================
   CONFIGURACIÓN CENTRALIZADA DE MEDICIÓN (Google Analytics / Meta Pixel / Google Ads)
   =====================================================================
   Completa los valores null con los identificadores reales del negocio
   cuando estén disponibles y descomenta el bloque de Meta Pixel más abajo
   si algún día se activa.

   Eventos de conversión que ya están instrumentados en index.html
   mediante window.trackEvent(nombre, datos):
     - whatsapp-float        (clic en botón flotante de WhatsApp) [Google Ads: conversión "WhatsApp"]
     - whatsapp-hero         (clic en "Hablar por WhatsApp" de la portada) [Google Ads: conversión "WhatsApp"]
     - whatsapp-promocion    (clic en "Consultar promoción") [Google Ads: conversión "WhatsApp"]
     - whatsapp-faq          (clic en "¿Otra pregunta? Escríbenos por WhatsApp") [Google Ads: conversión "WhatsApp"]
     - whatsapp-sin-resultados (clic en "CONSULTAR POR WHATSAPP" cuando no hay autos) [Google Ads: conversión "WhatsApp"]
     - whatsapp-promo6x5     (clic en "Cotizar promoción 6×5 por WhatsApp") [Google Ads: conversión "WhatsApp"]
     - whatsapp-espera       (clic en "¿No quieres esperar?" mientras carga /buscar) [Google Ads: conversión "WhatsApp"]
     - ver_vehiculos         (se mostró la lista de resultados) [Meta: ViewContent]
     - elegir_vehiculo       (eligió un vehículo en los resultados) [Meta: AddToCart]
     - cotizacion_generada   (se creó y guardó el código de cotización, 1 vez por código) [Meta: Lead]
     - whatsapp_intento_apertura (pulsó un botón que abre WhatsApp con la cotización, 1 vez por código)
                              [Meta: Contact] [Google Ads: conversión "WhatsApp", con transaction_id = código]
     - cotizacion_email_enviada (el SERVIDOR confirmó el envío del correo, 1 vez por código y correo)
     - reserva_confirmada    NUNCA se envía desde el navegador: debe enviarlo el backend
                              cuando la reserva tenga pago real registrado.
     (El antiguo evento "solicitar_confirmacion" se dejó de enviar el 2026-10-07:
      mezclaba "generó un código" con "abrió WhatsApp" y se leía como solicitud enviada.
      Ver docs/medicion-conversiones.md.)
     - mobile-cta-cotizar    (clic en barra fija móvil "Cotizar ahora")
     - cotizador_buscar      (uso del buscador de disponibilidad)
     - cotizar-vehiculo      (clic en "Cotizar este vehículo" por auto)
     - reserva_creada        (reserva generada antes de ir a pagar)
     - contacto_whatsapp     (envío del formulario de contacto) [Google Ads: conversión "WhatsApp"]
     - click_telefono        (clic en un enlace tel:)
     - click_correo          (clic en un enlace mailto:)
     - click_como_llegar     (clic en el botón/enlace "Cómo llegar")
   ===================================================================== */

window.ANALYTICS_CONFIG = {
  GOOGLE_ANALYTICS_ID: "G-Y6QMWQ7Z3T",   // GA4, propiedad "www.glaciaresrentacar.cl"
  GOOGLE_ADS_ID: "AW-16582335899",
  GOOGLE_ADS_CONVERSION_LABEL: "AxklCK-F9IoaEJu7ieM9", // Acción de conversión "WhatsApp"
  META_PIXEL_ID: "415096147540038", // Pixel "Los Glaciares"
};

/* Función central de tracking. Mientras no haya IDs configurados,
   solo registra el evento en consola (modo silencioso) para no romper
   la ejecución ni inventar datos de medición. */
/* Mapa embudo interno -> eventos ESTANDAR del Pixel de Meta.
   Los eventos estandar son los que Meta usa para optimizar campanas y
   construir publicos; el resto de los eventos internos se sigue enviando
   como trackCustom con su propio nombre. */
window.META_STANDARD_EVENTS = {
  cotizador_buscar: 'Search',          // busco disponibilidad
  ver_vehiculos: 'ViewContent',        // vio la lista de vehiculos disponibles
  elegir_vehiculo: 'AddToCart',        // eligio un vehiculo y pasa a personalizar
  cotizacion_generada: 'Lead',         // cotizacion creada y guardada (1 vez por codigo)
  whatsapp_intento_apertura: 'Contact', // intento de abrir WhatsApp (no prueba que se envio)
  contacto_whatsapp: 'Lead',           // envio el formulario de contacto
  reserva_creada: 'InitiateCheckout',  // reserva generada antes de pagar
};

/* Eventos del sitio que además disparan una acción de conversión de Google Ads
   (etiqueta directa). Para no DUPLICAR: un mismo evento se mide en Google Ads
   O por esta etiqueta O importándolo desde GA4, nunca de las dos formas.
   - whatsapp_intento_apertura: usa la acción "WhatsApp" existente (secundaria recomendada).
   - cotizacion_generada / cotizacion_email_enviada: dejar en null e importarlos
     desde GA4 como eventos clave; o crear la acción en Google Ads y pegar aquí la
     etiqueta (y NO importarlos desde GA4).
   Siempre se envía transaction_id = código de cotización: Google Ads descarta
   conversiones repetidas con el mismo código. */
window.ADS_EVENT_LABELS = {
  whatsapp_intento_apertura: 'AxklCK-F9IoaEJu7ieM9', // acción "WhatsApp"
  cotizacion_generada: null,
  cotizacion_email_enviada: null,
};

window.trackEvent = function (eventName, data) {
  try {
    if (window.ANALYTICS_CONFIG.GOOGLE_ANALYTICS_ID && typeof gtag === 'function') {
      gtag('event', eventName, data || {});
    }
    var adsLabel = window.ADS_EVENT_LABELS && window.ADS_EVENT_LABELS[eventName];
    if (adsLabel && window.ANALYTICS_CONFIG.GOOGLE_ADS_ID && typeof gtag === 'function') {
      var conv = { send_to: window.ANALYTICS_CONFIG.GOOGLE_ADS_ID + '/' + adsLabel };
      if (data && typeof data.value === 'number') { conv.value = data.value; conv.currency = data.currency || 'CLP'; }
      if (data && data.transaction_id) conv.transaction_id = data.transaction_id;
      gtag('event', 'conversion', conv);
    }
    if (window.ANALYTICS_CONFIG.META_PIXEL_ID && typeof fbq === 'function') {
      var stdName = window.META_STANDARD_EVENTS[eventName];
      if (stdName) {
        fbq('track', stdName, window.buildMetaParams ? window.buildMetaParams(eventName, data) : (data || {}));
      } else {
        fbq('trackCustom', eventName, data || {});
      }
    }
    if (!window.ANALYTICS_CONFIG.GOOGLE_ANALYTICS_ID && !window.ANALYTICS_CONFIG.META_PIXEL_ID) {
      console.debug('[trackEvent]', eventName, data || {});
    }
  } catch (e) {
    console.warn('trackEvent error', e);
  }
};

/* Normaliza los datos del sitio a los parametros que espera Meta
   (content_name, content_category, value, currency, etc.). Nunca lanza:
   si algo falta, devuelve lo que haya. */
window.buildMetaParams = function (eventName, data) {
  var d = data || {};
  var out = {};
  try {
    if (d.vehicle || d.content_name) out.content_name = d.vehicle || d.content_name;
    if (d.category) out.content_category = d.category;
    if (d.id) { out.content_ids = [String(d.id)]; out.content_type = 'product'; }
    if (typeof d.value === 'number' && !isNaN(d.value)) { out.value = d.value; out.currency = 'CLP'; }
    if (d.from) out.search_string = d.from + (d.to ? ' -> ' + d.to : '');
    if (typeof d.results === 'number') out.num_items = d.results;
    if (d.requestCode) out.content_name = out.content_name || d.requestCode;
  } catch (e) { /* datos incompletos: enviamos el evento igual */ }
  return out;
};

/* ---------------------------------------------------------------------
   Carga de gtag.js (Google Analytics y/o Google Ads).
   Se activa automáticamente en cuanto haya un GOOGLE_ANALYTICS_ID o un
   GOOGLE_ADS_ID configurado arriba — no hace falta tocar el <head> del
   sitio a mano.
   --------------------------------------------------------------------- */
if (window.ANALYTICS_CONFIG.GOOGLE_ANALYTICS_ID || window.ANALYTICS_CONFIG.GOOGLE_ADS_ID) {
  (function () {
    var primaryId = window.ANALYTICS_CONFIG.GOOGLE_ANALYTICS_ID || window.ANALYTICS_CONFIG.GOOGLE_ADS_ID;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + primaryId;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    gtag('js', new Date());
    if (window.ANALYTICS_CONFIG.GOOGLE_ANALYTICS_ID) {
      gtag('config', window.ANALYTICS_CONFIG.GOOGLE_ANALYTICS_ID);
    }
    if (window.ANALYTICS_CONFIG.GOOGLE_ADS_ID) {
      gtag('config', window.ANALYTICS_CONFIG.GOOGLE_ADS_ID);
    }
  })();
}

/* ---------------------------------------------------------------------
   META PIXEL (Facebook / Instagram)
   Se carga solo si META_PIXEL_ID esta completado arriba. Con el ID en
   null el sitio funciona exactamente igual que antes (sin pixel).
   --------------------------------------------------------------------- */
if (window.ANALYTICS_CONFIG.META_PIXEL_ID) {
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
  n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
  document,'script','https://connect.facebook.net/en_US/fbevents.js');
  fbq('init', window.ANALYTICS_CONFIG.META_PIXEL_ID);
  fbq('track', 'PageView');
}

/* =====================================================================
   CONVERSIÓN DE GOOGLE ADS "WhatsApp"
   =====================================================================
   Los dos puntos de WhatsApp instrumentados (botón flotante y formulario
   de contacto) abren WhatsApp en una PESTAÑA NUEVA (target="_blank" /
   window.open), así que la pestaña del sitio nunca navega fuera: basta
   con disparar el evento de conversión en paralelo al clic, sin
   interceptar ni retrasar la apertura de WhatsApp.
   --------------------------------------------------------------------- */
window.reportAdsConversion = function () {
  try {
    if (typeof gtag === 'function' && window.ANALYTICS_CONFIG.GOOGLE_ADS_ID && window.ANALYTICS_CONFIG.GOOGLE_ADS_CONVERSION_LABEL) {
      gtag('event', 'conversion', {
        'send_to': window.ANALYTICS_CONFIG.GOOGLE_ADS_ID + '/' + window.ANALYTICS_CONFIG.GOOGLE_ADS_CONVERSION_LABEL,
      });
    }
  } catch (e) {
    console.warn('reportAdsConversion error', e);
  }
};

/* gtag_report_conversion(url): variante estándar recomendada por Google
   Ads para un enlace que SÍ navega en la MISMA pestaña (dispara la
   conversión y recién en el callback redirige a `url`, con un timeout
   de seguridad para no bloquear la navegación si gtag no responde).
   No se usa hoy en whatsapp-float ni contacto_whatsapp (ver arriba),
   pero queda disponible por si en el futuro se agrega un botón de
   WhatsApp sin target="_blank". */
window.gtag_report_conversion = function (url) {
  var called = false;
  var callback = function () {
    if (called) return;
    called = true;
    if (typeof url !== 'undefined') {
      window.location = url;
    }
  };
  try {
    if (typeof gtag === 'function' && window.ANALYTICS_CONFIG.GOOGLE_ADS_ID && window.ANALYTICS_CONFIG.GOOGLE_ADS_CONVERSION_LABEL) {
      gtag('event', 'conversion', {
        'send_to': window.ANALYTICS_CONFIG.GOOGLE_ADS_ID + '/' + window.ANALYTICS_CONFIG.GOOGLE_ADS_CONVERSION_LABEL,
        'event_callback': callback,
        'event_timeout': 2000,
      });
    } else {
      callback();
    }
  } catch (e) {
    console.warn('gtag_report_conversion error', e);
    callback();
  }
  // Fallback de seguridad: si gtag no llegó a cargar (bloqueador de
  // anuncios, red caída, etc.) igual se completa la redirección.
  setTimeout(callback, 2000);
  return false;
};

/* =====================================================================
   ORIGEN DEL CONTACTO POR WHATSAPP (2026-12-05)
   =====================================================================
   Agrega al final de cada mensaje de WhatsApp que sale del sitio una
   referencia corta, por ejemplo "Ref: G-4821", para saber de dónde llegó
   el cliente al leer el chat:
     G = anuncio de Google Ads (gclid / gbraid / wbraid / gad_source, o utm_source=google + utm_medium=cpc)
     M = Facebook / Instagram (fbclid o utm_source=facebook|instagram|meta)
     O = búsqueda normal de Google (sin anuncio)
     W = otro origen o entrada directa
   El número de 4 dígitos identifica al visitante (se repite si vuelve a
   escribir). Se recuerda 30 días en el navegador; una nueva visita desde un
   anuncio reemplaza el origen anterior. Los anuncios de Meta que abren
   WhatsApp directo NO pasan por el sitio: esos chats se reconocen por la
   tarjeta del anuncio que muestra WhatsApp Business arriba del chat.
   --------------------------------------------------------------------- */
(function () {
  var KEY = 'glaciares_origen';
  var MAX_AGE = 30 * 86400000;
  function rnd() { return String(1000 + Math.floor(Math.random() * 9000)); }
  function read() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (o && o.c && o.n && Date.now() - (o.ts || 0) < MAX_AGE) return o;
    } catch (e) {}
    return null;
  }
  function save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }

  var cur = read();
  var memo = null; // respaldo si el navegador no permite guardar
  try {
    var p = new URLSearchParams(location.search);
    var src = (p.get('utm_source') || '').toLowerCase();
    var med = (p.get('utm_medium') || '').toLowerCase();
    var code = null;
    if (p.get('gclid') || p.get('gbraid') || p.get('wbraid') || p.get('gad_source') ||
        (src === 'google' && /cpc|ppc|paid/.test(med))) code = 'G';
    else if (p.get('fbclid') || /^(facebook|instagram|meta|fb|ig)$/.test(src)) code = 'M';
    if (code) {
      cur = { c: code, n: (cur && cur.n) || rnd(), ts: Date.now() };
      save(cur);
    } else if (!cur) {
      var ref = document.referrer || '';
      var external = ref && ref.indexOf(location.host) === -1;
      cur = { c: external && /(^|\.)google\./.test(ref.split('/')[2] || '') ? 'O' : 'W', n: rnd(), ts: Date.now() };
      save(cur);
    }
  } catch (e) {}
  memo = cur || { c: 'W', n: rnd(), ts: Date.now() };

  function ref() { var o = read() || memo; return 'Ref: ' + o.c + '-' + o.n; }
  function tagText(text) {
    text = text || '';
    if (/Ref: [GMOW]-\d{4}/.test(text)) return text;
    return (text ? text + '\n\n' : '') + ref();
  }
  function isWa(url) { return /(^https?:\/\/)?(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//i.test(url || ''); }
  function tagUrl(url) {
    try {
      if (!isWa(url)) return url;
      var u = new URL(url, location.href);
      u.searchParams.set('text', tagText(u.searchParams.get('text')));
      return u.toString();
    } catch (e) { return url; }
  }
  window.GlaciaresOrigen = { ref: ref, tagText: tagText, tagUrl: tagUrl, current: function () { return read() || memo; } };

  // Enlaces <a href="https://wa.me/..."> (también los que se crean después):
  // se etiquetan justo antes de abrirse.
  function onClick(ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (a && isWa(a.getAttribute('href'))) a.setAttribute('href', tagUrl(a.href));
  }
  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', onClick, true);

  // WhatsApp abierto con window.open(url).
  var origOpen = window.open;
  window.open = function (url) {
    var args = Array.prototype.slice.call(arguments);
    if (typeof url === 'string' && isWa(url)) args[0] = tagUrl(url);
    return origOpen.apply(window, args);
  };
})();
