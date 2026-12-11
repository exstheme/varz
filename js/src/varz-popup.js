/*! VARZ popup | MIT | https://varz.dev */
'use strict';
/**
 * VARZ popup - a popup or side panel (an element with an id, opened by a data-varz button) that also opens by
 * itself: after some time, after scrolling, on exit intent. Needs varz.js (varz.activator, varz.util).
 *
 *   <div id="newsletter" role="dialog" aria-modal="true" data-vz-focus data-vz-trap data-vz-lock
 *       data-vz-open="delay:5,scroll:50,exit" data-vz-open-repeat="days:7"> ... </div>
 *
 * data-vz-open - comma separated, the first one wins:
 *   delay:N  - N seconds on the page
 *   scroll:N - N % of the page scrolled (a page that does not scroll: only scroll:0)
 *   exit     - the pointer leaves through the top of the window (mouse / trackpad only)
 * data-vz-open-repeat - how often:
 *   closed (default) - on every page view until it was closed (any way, also after its button opened it)
 *   page             - every page view
 *   session          - once per browser session (sessionStorage)
 *   days:N           - once every N days (localStorage)
 *   Remembered per page path and id ("varz-open:/path#id"), no cookies; blocked storage = every page view.
 * data-vz-open-key="name" - one memory for the whole site instead of per page (a cookie / notice bar).
 *
 * It opens as its button does: focus moves in, data-vz-trap / data-vz-lock work, Esc and the button's
 * data-vz-deactivate-on close it (Esc without a button); focus returns where it was. Never two at once: a
 * trigger that fires while another dialog / panel is open waits until it closes (exit intent: until the
 * next exit); an element that is not a
 * role="dialog" (a notice bar) neither waits nor blocks. Popups added later count too.
 * The show / hide transition is the popup's CSS (prefers-reduced-motion: the stylesheet's business).
 *
 * From code: varz.popup.open(el) - the same, without the repeat rule.
 */
(function () {
	var varz = window.varz;
	if (!varz || !varz.activator || !varz.util) {
		return;
	}
	var A = varz.activator;
	var on = function (el) {
		return el.classList.contains(varz.className);
	};
	var dialog = function (el) {
		return el.getAttribute('role') === 'dialog';
	};

	var P = {
		scrolls: [],
		exits: [],
		key: function (el) {
			return 'varz-open:' + (el.getAttribute('data-vz-open-key') || location.pathname + '#' + el.id);
		},
		/** get (value undefined) or set a stored mark; null when the storage is blocked */
		store: function (kind, el, value) {
			try {
				var s = window[kind];
				return value === undefined ? s.getItem(P.key(el)) : s.setItem(P.key(el), value);
			} catch (e) {
				return null;
			}
		},
		repeat: function (el) {
			return (el.getAttribute('data-vz-open-repeat') || 'closed').trim();
		},
		/** due by its repeat rule */
		due: function (el) {
			var repeat = P.repeat(el);
			var days = /^days:([\d.]+)$/.exec(repeat);
			if (repeat === 'page') {
				return true;
			}
			if (repeat === 'session') {
				return !P.store('sessionStorage', el);
			}
			if (days) {
				return Date.now() - (+P.store('localStorage', el) || 0) >= days[1] * 864e5;
			}
			return !P.store('localStorage', el);
		},
		/** opens el as its button would (no repeat rule) */
		open: function (el) {
			var button = window.CSS && CSS.escape ? document.querySelector('[data-varz][aria-controls="' + CSS.escape(el.id) + '"]') : null;
			var focused = document.activeElement;
			el.vzOpener = null;
			A.toggleElementsArray(
				[el],
				'activate',
				varz.className,
				((button && button.getAttribute('data-vz-deactivate-on')) || 'esc').split(','),
				false,
				focused && focused !== document.body ? focused : null
			);
		},
		/** a trigger fired: true = done with this popup, false = another one is open - later */
		fire: function (el) {
			if (el.vzOpenDone || on(el)) {
				el.vzOpenDone = true;
				return true;
			}
			if (
				dialog(el) &&
				A.opened.some(function (o) {
					return on(o) && dialog(o);
				})
			) {
				return false;
			}
			el.vzOpenDone = true;
			var repeat = P.repeat(el);
			if (repeat === 'session') {
				P.store('sessionStorage', el, '1');
			} else if (repeat.indexOf('days:') === 0) {
				P.store('localStorage', el, String(Date.now()));
			}
			P.open(el);
			return true;
		},
		watch: function (el) {
			if (el.vzOpenWatched || !el.id) {
				return;
			}
			el.vzOpenWatched = true;
			if (P.repeat(el) === 'closed') {
				el.addEventListener('varz-deactivated', function () {
					P.store('localStorage', el, '1');
					el.vzOpenDone = true;
				});
			}
			if (!P.due(el)) {
				return;
			}
			var retry = function () {
				if (!P.fire(el)) {
					setTimeout(retry, 1000);
				}
			};
			el.getAttribute('data-vz-open')
				.split(',')
				.forEach(function (part) {
					var m = /^\s*(delay|scroll|exit)(?::\s*([\d.]+))?\s*$/.exec(part);
					var n = m && m[2] ? +m[2] : 0;
					if (!m) {
						return;
					}
					if (m[1] === 'delay') {
						setTimeout(retry, n * 1000);
					} else if (m[1] === 'scroll') {
						P.scrolls.push({ el: el, at: n });
					} else {
						P.exits.push(el);
					}
				});
			P.scrolled();
		},
		scrolled: function () {
			var max = document.documentElement.scrollHeight - window.innerHeight;
			var at = max > 0 ? (window.scrollY / max) * 100 : 0;
			P.scrolls = P.scrolls.filter(function (s) {
				return !s.el.vzOpenDone && !(at >= s.at && P.fire(s.el));
			});
		},
	};

	window.addEventListener('scroll', P.scrolled, { passive: true });
	// a scroll point passed while another popup was open: a second after it closes (exit: the next exit)
	document.addEventListener(
		'varz-deactivated',
		function () {
			setTimeout(P.scrolled, 1000);
		},
		true
	);
	if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
		document.addEventListener('mouseout', function (e) {
			if (!e.relatedTarget && e.clientY <= 0) {
				P.exits = P.exits.filter(function (el) {
					return !el.vzOpenDone && !P.fire(el);
				});
			}
		});
	}
	var scan = function () {
		document.querySelectorAll('[data-vz-open]').forEach(P.watch);
	};
	varz.util.ready(function () {
		scan();
		varz.util.onAdded(scan);
	});

	varz.popup = P;
})();
