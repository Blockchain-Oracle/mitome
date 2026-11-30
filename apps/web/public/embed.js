/*! Mitome embed. SPDX-License-Identifier: Apache-2.0
 *
 * Puts a Mitome form on any page. The form runs in an iframe on Mitome's own
 * origin, so answers are sealed there and never pass through this page.
 *
 *   Inline:     <div data-mitome-form="SLUG" style="height:600px"></div>
 *   Full page:  <div data-mitome-form="SLUG" data-mitome-fullpage></div>
 *   Popup:      <button data-mitome-popup="SLUG">Open the form</button>
 *   Slider:     <button data-mitome-slider="SLUG">Open the form</button>
 *   <script src="https://app.mitome.site/embed.js" async></script>
 *
 * Options (attributes on the same element):
 *   data-mitome-hidden="ref=launch,team=growth"  values for the form's hidden fields
 *   data-mitome-auto-close="3000"                popup/slider: close N ms after the answer is recorded
 *
 * Events, dispatched on the element and bubbling to window (event.detail = { slug }):
 *   mitome:ready  mitome:started  mitome:submitted  mitome:recorded  mitome:close
 * They say what happened, never who answered or what: no receipt ids, and no
 * auto-resize (a height that follows the answers would describe them).
 * Or from script: Mitome.open(slug, { mode: 'popup' | 'slider' }), Mitome.close(),
 *   Mitome.on('submitted', fn).
 */
(function () {
  'use strict';
  if (window.Mitome && window.Mitome.__loaded) return;

  var script = document.currentScript || document.querySelector('script[src*="embed.js"]');
  var ORIGIN = new URL(script ? script.src : location.href).origin;
  var listeners = {};
  var open = null; // { overlay, iframe, el, slug }

  var css =
    '.mitome-frame{border:0;width:100%;height:100%;display:block;color-scheme:normal}' +
    '.mitome-full{position:fixed;inset:0;width:100vw;height:100dvh;z-index:2147483000;background:#fff}' +
    '.mitome-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);opacity:0;transition:opacity .2s ease}' +
    '.mitome-overlay.mitome-in{opacity:1}' +
    '.mitome-panel{position:relative;width:min(760px,calc(100vw - 32px));height:min(680px,calc(100dvh - 32px));border-radius:14px;overflow:hidden;background:#fff;box-shadow:0 24px 64px rgba(0,0,0,.25);transform:translateY(12px) scale(.98);transition:transform .25s cubic-bezier(.22,1,.36,1)}' +
    '.mitome-in .mitome-panel{transform:none}' +
    '.mitome-slider{align-items:stretch;justify-content:flex-end}' +
    '.mitome-slider .mitome-panel{width:min(520px,100vw);height:100dvh;border-radius:0;transform:translateX(100%)}' +
    '.mitome-slider.mitome-in .mitome-panel{transform:none}' +
    // all:unset first: the host page's own button styles (padding, height, fonts) must not move the cross.
    '.mitome-close{all:unset;position:absolute;top:10px;right:10px;z-index:1;box-sizing:border-box;width:32px;height:32px;display:flex;align-items:center;justify-content:center;border-radius:999px;background:rgba(0,0,0,.6);color:#fff;cursor:pointer}' +
    '.mitome-close svg{display:block;width:14px;height:14px}' +
    '.mitome-close:focus-visible{outline:2px solid #0070f3;outline-offset:2px}' +
    '.mitome-spinner{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}' +
    '.mitome-spinner::after{content:"";width:22px;height:22px;border-radius:50%;border:2px solid rgba(0,0,0,.2);border-right-color:transparent;animation:mitome-spin .8s linear infinite}' +
    '@keyframes mitome-spin{to{transform:rotate(360deg)}}' +
    '@media (max-width:640px){.mitome-overlay:not(.mitome-slider) .mitome-panel{width:100vw;height:100dvh;border-radius:0}}' +
    '@media (prefers-reduced-motion:reduce){.mitome-overlay,.mitome-panel{transition:none}}';

  function injectStyles() {
    if (document.getElementById('mitome-embed-css')) return;
    var style = document.createElement('style');
    style.id = 'mitome-embed-css';
    style.textContent = css;
    document.head.appendChild(style);
  }

  function formUrl(slug, el) {
    var url = new URL('/embed/' + encodeURIComponent(slug), ORIGIN);
    var hidden = el && el.getAttribute('data-mitome-hidden');
    if (hidden) {
      hidden.split(',').forEach(function (pair) {
        var i = pair.indexOf('=');
        if (i > 0) url.searchParams.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
      });
    }
    return url.toString();
  }

  function frame(slug, el) {
    var iframe = document.createElement('iframe');
    iframe.className = 'mitome-frame';
    iframe.src = formUrl(slug, el);
    iframe.title = 'Form';
    iframe.allow = 'clipboard-write; publickey-credentials-get *';
    iframe.setAttribute('data-mitome-slug', slug);
    return iframe;
  }

  function emit(name, detail, el) {
    // Dispatched on the element, it bubbles up to document and window too.
    var target = el && el.isConnected ? el : window;
    target.dispatchEvent(new CustomEvent('mitome:' + name, { detail: detail, bubbles: true }));
    (listeners[name] || []).forEach(function (fn) {
      try {
        fn(detail);
      } catch (e) {
        setTimeout(function () {
          throw e;
        });
      }
    });
  }

  // --- Inline and full page --------------------------------------------------
  function mountInline(el) {
    if (el.__mitome) return;
    el.__mitome = true;
    var slug = el.getAttribute('data-mitome-form');
    var iframe = frame(slug, el);
    if (el.hasAttribute('data-mitome-fullpage')) {
      iframe.classList.add('mitome-full');
      document.documentElement.style.overflow = 'hidden';
    } else if (!el.style.height && el.clientHeight < 50) {
      el.style.height = '600px';
    }
    el.appendChild(iframe);
  }

  // --- Popup and slider ------------------------------------------------------
  function openForm(slug, opts, el) {
    closeForm();
    injectStyles();
    var mode = (opts && opts.mode) || 'popup';
    var overlay = document.createElement('div');
    overlay.className = 'mitome-overlay' + (mode === 'slider' ? ' mitome-slider' : '');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Form');
    var panel = document.createElement('div');
    panel.className = 'mitome-panel';
    var spinner = document.createElement('div');
    spinner.className = 'mitome-spinner';
    var close = document.createElement('button');
    close.className = 'mitome-close';
    close.type = 'button';
    close.setAttribute('aria-label', 'Close the form');
    close.innerHTML = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    close.onclick = closeForm;
    var iframe = frame(slug, el);
    iframe.style.position = 'relative';
    iframe.addEventListener('load', function () {
      spinner.remove();
    });
    panel.appendChild(spinner);
    panel.appendChild(iframe);
    panel.appendChild(close);
    overlay.appendChild(panel);
    overlay.addEventListener('mousedown', function (e) {
      if (e.target === overlay) closeForm();
    });
    document.body.appendChild(overlay);
    var restoreOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    var lastFocus = document.activeElement;
    open = {
      overlay: overlay,
      iframe: iframe,
      el: el,
      slug: slug,
      autoClose: el ? Number(el.getAttribute('data-mitome-auto-close')) || 0 : (opts && opts.autoClose) || 0,
      restore: function () {
        document.documentElement.style.overflow = restoreOverflow;
        if (lastFocus && lastFocus.focus) lastFocus.focus();
      },
    };
    requestAnimationFrame(function () {
      overlay.classList.add('mitome-in');
      iframe.focus();
    });
  }

  function closeForm() {
    if (!open) return;
    // Mid-send, closing could leave the answer unfinished: ask first.
    if (open.iframe.__mitomeBusy && !window.confirm('Your answer is still being recorded. Close the form anyway?')) return;
    var o = open;
    open = null;
    o.overlay.classList.remove('mitome-in');
    setTimeout(function () {
      o.overlay.remove();
    }, 220);
    o.restore();
    emit('close', { slug: o.slug }, o.el);
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && open) closeForm();
  });

  document.addEventListener('click', function (e) {
    var target = e.target && e.target.closest && e.target.closest('[data-mitome-popup],[data-mitome-slider]');
    if (!target) return;
    e.preventDefault();
    var slider = target.hasAttribute('data-mitome-slider');
    openForm(target.getAttribute(slider ? 'data-mitome-slider' : 'data-mitome-popup'), { mode: slider ? 'slider' : 'popup' }, target);
  });

  // --- Messages from the form --------------------------------------------------
  window.addEventListener('message', function (e) {
    if (e.origin !== ORIGIN || !e.data || typeof e.data.type !== 'string' || e.data.type.indexOf('mitome:') !== 0) return;
    var source = null;
    var frames = document.querySelectorAll('iframe[data-mitome-slug]');
    for (var i = 0; i < frames.length; i++) if (frames[i].contentWindow === e.source) source = frames[i];
    if (!source) return;
    var name = e.data.type.slice(7);
    var host = open && open.iframe === source ? open.el : source.parentElement;
    if (name === 'busy') {
      source.__mitomeBusy = !!e.data.busy;
      return;
    }
    if (name === 'redirect') {
      // The form's redirect ending: web links only.
      try {
        var target = new URL(String(e.data.url));
        if (target.protocol === 'https:' || target.protocol === 'http:') location.assign(target.href);
      } catch (err) {}
      return;
    }
    if (['ready', 'started', 'submitted', 'recorded'].indexOf(name) === -1) return;
    emit(name, { slug: e.data.slug }, host);
    // Only once Midnight has the answer: until then the form may need to finish it.
    if (name === 'recorded' && open && open.iframe === source && open.autoClose > 0) setTimeout(closeForm, open.autoClose);
  });

  // --- Start -----------------------------------------------------------------
  function scan() {
    injectStyles();
    var inline = document.querySelectorAll('[data-mitome-form]');
    for (var i = 0; i < inline.length; i++) mountInline(inline[i]);
  }

  window.Mitome = {
    __loaded: true,
    open: function (slug, opts) {
      openForm(slug, opts, null);
    },
    close: closeForm,
    on: function (name, fn) {
      (listeners[name] = listeners[name] || []).push(fn);
    },
    scan: scan,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
  else scan();
})();
