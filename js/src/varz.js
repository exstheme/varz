/*! VARZ.js 1.4.3 | MIT | https://varz.dev */
'use strict';
/**
 * VARZ.js - the .vz class from data attributes, no other JavaScript needed.
 *
 * CLICKS: an element with data-varz is a trigger
 *   data-vz-toggle / data-vz-activate / data-vz-deactivate - what gets / loses the class, comma separated:
 *     self, parent, grandparent, child, prev, next, children, siblings, parentSiblings, siblingsChildren,
 *     parentSiblingsChildren, selectorSiblings, selector (elements matching data-vz-selector)
 *   data-vz-selector - CSS selector for "selector" / "selectorSiblings"
 *   data-vz-deactivate-on - click (outside), esc, focusout (the focus moves outside - Tab), scroll (the page),
 *     resize (the viewport width changes)
 *   data-vz-self-deactivation - no activation when the trigger (or its parent) is already active (accordion)
 *   data-vz-prevent - no default action (a link that opens a popup still works without JavaScript)
 *
 * ACCESSIBILITY (see varz.activator.a11y): ARIA states follow the class; data-vz-focus, data-vz-trap,
 *   data-vz-lock on the element that opens
 * SCROLL (varz.scroll): data-vz-event="inview" | "scrolled" | "spy"
 * KEYBOARD (varz.keys): arrow keys in role="tablist" and role="menu" (automatic, menus: a letter jumps too)
 *   and data-vz-keys groups
 * SIZE (varz.size): data-vz-size="--name" - the element's height as a CSS variable on <html>
 * THEME (varz.ui): data-vz-theme - a light / dark switch (<html data-theme>, remembered)
 * DETAILS (varz.ui): <details> gets .vz while open
 * DIALOG (varz.ui): data-vz-dialog="#id" opens a native modal <dialog>; data-vz-close closes it, so does the backdrop
 * FIT (varz.ui): data-vz-fit - an opened popup / tooltip / dropdown stays in the window: flipped to the other side
 *   (data-vz-flip-x / data-vz-flip-y), else moved back in; data-vz-fit="hover" also for CSS hover / focus ones
 *
 * Events on every element whose class changes: "varz-activated" / "varz-deactivated" - they do not bubble
 * (listen on the element, or on document in the capture phase).
 * MEDIA: a closed element pauses the <video>, <audio>, Vimeo and YouTube embeds inside it (YouTube: the embed
 *   src needs enablejsapi=1, as in the players varz.media makes) - no sound from a closed popup or tab.
 *
 * Shared by the VARZ components (varz-slider.js, varz-lightbox.js, varz-video.js): varz.util, varz.media,
 * varz.vars / varz.varsHtml (prefixed builds: <html data-vz-prefix>).
 *
 * TODO: styles and props in data attributes to add and remove when toggling; delayed toggling.
 */
var varz = varz ? varz : {};

varz.version = '1.4.3';

/** the active class */
varz.className = varz.className || 'vz';

/* ---------- prefixed builds ---------- */

/**
 * With a prefixed build (varz-prefixed*.css: --vz-p instead of --p) mark the page: <html data-vz-prefix>.
 * The scripts write the styles of the markup they make (slider controls, lightbox, toasts ...) in plain form;
 * varz.vars() / varz.varsHtml() turn them into the page's form - unchanged on plain pages.
 */
varz.prefix = varz.prefix !== undefined ? varz.prefix : document.documentElement.hasAttribute('data-vz-prefix') ? 'vz-' : '';

/** plain style declarations ("--d:flex;--p:8px") in the page's form */
varz.vars = function (style) {
	return varz.prefix ? String(style).replace(/(^|;)(\s*)--(?=[a-z])/g, '$1$2--' + varz.prefix) : style;
};

/** markup made by a script: the style attributes in the page's form */
varz.varsHtml = function (html) {
	return varz.prefix
		? String(html).replace(/(\sstyle=")([^"]*)"/g, function (all, start, style) {
				return start + varz.vars(style) + '"';
			})
		: html;
};

/* ---------- shared helpers ---------- */

varz.util = varz.util
	? varz.util
	: {
			reducedMotion: function () {
				return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
			},

			/** el is shown: it has a box and is not visibility: hidden */
			shown: function (el) {
				return !!(el.getClientRects().length && window.getComputedStyle(el).visibility !== 'hidden');
			},

			/** visible, focusable elements inside root */
			focusable: function (root) {
				return Array.prototype.filter.call(
					root.querySelectorAll('a[href],button:not([disabled]),input:not([type="hidden"]),select,textarea,[tabindex]'),
					function (el) {
						return el.getAttribute('tabindex') !== '-1' && (el.offsetWidth || el.offsetHeight || el.getClientRects().length);
					}
				);
			},

			/**
			 * Focus el without moving the page when it sits in a fixed / sticky box (a header's search): the browser
			 * would scroll to the box's place in the document. Only scrollers inside that box move to show el.
			 */
			focus: function (el) {
				var box = null;
				var scrollers = [];
				var inside = [];
				for (var p = el; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
					var css = window.getComputedStyle(p);
					if (p !== el && /auto|scroll/.test(css.overflowY) && p.scrollHeight > p.clientHeight) {
						scrollers.push(p);
					}
					if (/fixed|sticky/.test(css.position)) {
						box = p;
						inside = scrollers.slice();
					}
				}
				if (!box) {
					el.focus();
					return;
				}
				el.focus({ preventScroll: true });
				inside.forEach(function (s) {
					var r = el.getBoundingClientRect();
					var b = s.getBoundingClientRect();
					if (r.top < b.top) {
						s.scrollTop -= b.top - r.top;
					} else if (r.bottom > b.bottom) {
						s.scrollTop += r.bottom - b.bottom;
					}
				});
			},

			/** "%1$s of %2$s" (numbered) or "%s" (in order) with the arguments */
			format: function (text) {
				var args = Array.prototype.slice.call(arguments, 1);
				var i = 0;
				return String(text).replace(/%(\d)\$s|%s/g, function (all, n) {
					return args[n ? n - 1 : i++];
				});
			},

			/** hidden + display:none - an inline --d (VARZ display) wins over the hidden attribute alone */
			show: function (el, on) {
				el.hidden = !on;
				el.style.display = on ? '' : 'none';
			},

			number: function (value, fallback) {
				var n = parseFloat(value);
				return isNaN(n) ? fallback : n;
			},

			/** el itself and its descendants matching selector */
			within: function (el, selector) {
				if (!el || !el.querySelectorAll) {
					return [];
				}
				var found = Array.prototype.slice.call(el.querySelectorAll(selector));
				return el.matches && el.matches(selector) ? [el].concat(found) : found;
			},

			/**
			 * fn() once per frame after elements were added to the page (AJAX, Customizer partials) - one
			 * MutationObserver for every subscriber, made on the first one.
			 */
			added: [],
			onAdded: function (fn) {
				var U = varz.util;
				U.added.push(fn);
				if (U.observer || !('MutationObserver' in window)) {
					return;
				}
				var queued = false;
				U.observer = new MutationObserver(function (records) {
					if (queued) {
						return;
					}
					var added = records.some(function (r) {
						return r.addedNodes.length;
					});
					if (!added) {
						return;
					}
					queued = true;
					window.requestAnimationFrame(function () {
						queued = false;
						U.added.forEach(function (f) {
							f();
						});
					});
				});
				U.observer.observe(document.documentElement, { childList: true, subtree: true });
			},

			/** fn() when the document is ready */
			ready: function (fn) {
				if (document.readyState === 'loading') {
					document.addEventListener('DOMContentLoaded', fn);
				} else {
					fn();
				}
			},
		};

/* ---------- media URLs: YouTube, Vimeo, video files (varz-video.js, varz-lightbox.js) ---------- */

varz.media = varz.media
	? varz.media
	: {
			/** what a URL plays: { type: 'youtube' | 'vimeo' | 'file', src } - src autoplays; null for anything else */
			parse: function (url) {
				var a;
				try {
					a = new URL(url, document.baseURI);
				} catch (e) {
					return null;
				}
				var host = a.hostname.replace(/^(www|m)\./, '');
				var id;
				if (host === 'youtu.be') {
					id = a.pathname.slice(1);
				} else if (/^(youtube\.com|youtube-nocookie\.com)$/.test(host)) {
					id = a.searchParams.get('v') || (a.pathname.match(/^\/(?:embed|shorts|live)\/([^/?#]+)/) || [])[1];
				}
				if (id && /^[\w-]{6,}$/.test(id)) {
					// start time: 90, 90s, 1m30s
					var t = a.searchParams.get('t') || a.searchParams.get('start') || '';
					var m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
					var start = m ? +(m[1] || 0) * 3600 + +(m[2] || 0) * 60 + +(m[3] || 0) : 0;
					return {
						type: 'youtube',
						src: 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0&playsinline=1&enablejsapi=1' + (start ? '&start=' + start : ''),
					};
				}
				if (/^(player\.)?vimeo\.com$/.test(host)) {
					var v = a.pathname.match(/^\/(?:video\/)?(\d+)(?:\/([\da-f]+))?/);
					if (v) {
						var hash = v[2] || a.searchParams.get('h');
						return { type: 'vimeo', src: 'https://player.vimeo.com/video/' + v[1] + '?autoplay=1' + (hash ? '&h=' + hash : '') };
					}
				}
				if (/\.(mp4|webm|ogv|mov)$/i.test(a.pathname)) {
					return { type: 'file', src: a.href };
				}
				return null;
			},

			/**
			 * Pauses the media inside root: <video>, <audio>, Vimeo and YouTube embeds (YouTube: with
			 * enablejsapi=1 in the src). Runs for every element varz.js or a component closes ("varz-deactivated"):
			 * a video in a closed popup, tab or slide stops instead of playing on unseen.
			 */
			pause: function (root) {
				if (!root || !root.querySelectorAll) {
					return;
				}
				root.querySelectorAll('video, audio, iframe').forEach(function (el) {
					if (el.tagName !== 'IFRAME') {
						el.pause();
						return;
					}
					var src = el.getAttribute('src') || '';
					var msg = /youtube(-nocookie)?\.com\/embed\//.test(src)
						? '{"event":"command","func":"pauseVideo","args":""}'
						: /player\.vimeo\.com\//.test(src)
						? '{"method":"pause"}'
						: '';
					if (msg && el.contentWindow) {
						el.contentWindow.postMessage(msg, '*');
					}
				});
			},

			/**
			 * The player element: an iframe (YouTube, Vimeo) or a <video> (files), filling its box.
			 * link: the link it plays (video files) - its image becomes the poster (no black flash while loading),
			 * data-vz-captions="captions.vtt" adds a captions track (data-vz-captions-lang, default: the page
			 * language; data-vz-captions-label, default "Captions"), shown by default.
			 * muted: autoplay without a click (browsers only allow it muted).
			 */
			player: function (media, title, link, muted) {
				var el;
				if (media.type === 'file') {
					el = document.createElement('video');
					el.controls = true;
					el.autoplay = true;
					el.playsInline = true;
					el.muted = !!muted;
					el.preload = 'metadata';
					var img = link && link.querySelector('img');
					if (img && (img.currentSrc || img.src)) {
						el.poster = img.currentSrc || img.src;
					}
					var vtt = link && link.getAttribute('data-vz-captions');
					if (vtt) {
						var track = document.createElement('track');
						track.kind = 'captions';
						track.src = vtt;
						track.srclang = link.getAttribute('data-vz-captions-lang') || document.documentElement.lang || 'en';
						track.label = link.getAttribute('data-vz-captions-label') || 'Captions';
						track.default = true;
						el.appendChild(track);
					}
					// the track before the source: it loads with the video
					el.src = media.src;
				} else {
					el = document.createElement('iframe');
					el.src = media.src + (muted ? (media.type === 'youtube' ? '&mute=1' : '&muted=1') : '');
					el.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
					el.allowFullscreen = true;
					el.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
				}
				el.title = title || '';
				el.setAttribute('style', varz.vars('--d:block;--w:100%;--h:100%;--bw:0;--bgc:#000;'));
				return el;
			},
		};

/* ---------- clicks ---------- */

varz.activator = varz.activator
	? varz.activator
	: {
			inited: false,

			/** elements open with data-vz-focus / data-vz-trap / data-vz-lock, in opening order */
			opened: [],

			/** open groups that close on click / esc / scroll / resize: { els, on, opener, width } */
			watching: [],

			/** kept for older code - varz.util.focusable */
			focusable: function (root) {
				return varz.util.focusable(root);
			},

			/** the elements a trigger points at; context 'activate' / 'deactivate' keeps only those that change */
			getElementsArrayToToggle: function (el, toToggle, selector, context, className) {
				className = className || varz.className;
				var all = [];
				toToggle.forEach(function (item) {
					var target;
					switch (item.trim()) {
						case 'self':
							all.push(el);
							break;
						case 'parent':
							all.push(el.parentElement);
							break;
						case 'grandparent':
							all.push(el.parentElement && el.parentElement.parentElement);
							break;
						case 'child':
							all.push(el.firstElementChild);
							break;
						case 'prev':
							all.push(el.previousElementSibling);
							break;
						case 'next':
							all.push(el.nextElementSibling);
							break;
						case 'children':
							all.push.apply(all, el.children);
							break;
						case 'siblings':
							all.push.apply(all, el.parentElement.children);
							break;
						case 'parentSiblings':
							all.push.apply(all, el.parentElement.parentElement.children);
							break;
						case 'siblingsChildren':
							Array.prototype.forEach.call(el.parentElement.children, function (child) {
								all.push.apply(all, child.children);
							});
							break;
						case 'parentSiblingsChildren':
							Array.prototype.forEach.call(el.parentElement.parentElement.children, function (child) {
								all.push.apply(all, child.children);
							});
							break;
						case 'selectorSiblings':
							target = selector && document.querySelector(selector);
							if (target) {
								all.push.apply(all, target.parentElement.children);
							}
							break;
						// 'selector'
						default:
							if (selector) {
								all.push.apply(all, document.querySelectorAll(selector));
							}
					}
				});
				all = all.filter(Boolean);
				if (context === 'deactivate') {
					return all.filter(function (t) {
						return t.classList.contains(className);
					});
				}
				if (context === 'activate') {
					return all.filter(function (t) {
						return !t.classList.contains(className);
					});
				}
				return all;
			},

			/**
			 * Adds / removes / toggles the class on the elements (context: 'activate' | 'deactivate' | 'toggle').
			 * deactivateOn: when the opened elements close by themselves (click, esc, scroll, resize);
			 * opener: the clicked trigger (aria-expanded, focus return). The 5th argument is unused (older code).
			 */
			toggleElementsArray: function (elementsArray, context, className, deactivateOn, unused, opener) {
				var A = varz.activator;
				context = context || 'toggle';
				className = className || varz.className;
				elementsArray.forEach(function (el) {
					var on = context === 'activate' ? true : context === 'deactivate' ? false : !el.classList.contains(className);
					el.classList.toggle(className, on);
					A.a11y(el, on, opener);
					el.dispatchEvent(new Event(on ? 'varz-activated' : 'varz-deactivated'));
				});
				if (context !== 'deactivate' && deactivateOn && deactivateOn.length) {
					A.setDeactivateElementsEvents(elementsArray, className, deactivateOn, opener);
				}
			},

			/** the opened elements close on these events (one listener per event type for every group) */
			setDeactivateElementsEvents: function (elementsArray, className, deactivateOn, opener) {
				var A = varz.activator;
				className = className || varz.className;
				var els = elementsArray.filter(function (el) {
					return el.classList.contains(className);
				});
				if (!els.length) {
					return;
				}
				A.watching = A.watching.filter(function (group) {
					return !els.some(function (el) {
						return group.els.indexOf(el) > -1;
					});
				});
				A.watching.push({
					els: els,
					on: deactivateOn.map(function (s) {
						return s.trim();
					}),
					opener: opener && opener.nodeType === 1 ? opener : null,
					width: window.innerWidth,
					className: className,
				});
			},

			/** closes groups listening to an event - test(group) decides; esc closes only the last one opened */
			close: function (type, test, lastOnly) {
				var A = varz.activator;
				// groups whose elements were closed another way are dropped
				A.watching = A.watching.filter(function (group) {
					return group.els.some(function (el) {
						return el.classList.contains(group.className);
					});
				});
				var groups = A.watching.filter(function (group) {
					return group.on.indexOf(type) > -1 && (!test || test(group));
				});
				if (lastOnly) {
					groups = groups.slice(-1);
				}
				groups.forEach(function (group) {
					A.watching.splice(A.watching.indexOf(group), 1);
					A.toggleElementsArray(
						group.els.filter(function (el) {
							return el.classList.contains(group.className);
						}),
						'deactivate',
						group.className
					);
				});
			},

			/** the elements a trigger points at, with the class changed */
			toggle: function (el, toToggle, context, className, selector, deactivateOn) {
				var A = varz.activator;
				var targets = A.getElementsArrayToToggle(el, toToggle, selector || '', context || 'toggle', className);
				A.toggleElementsArray(targets, context || 'toggle', className, deactivateOn || [], false, el);
			},

			/**
			 * ACCESSIBILITY - runs for every element whose state changes (clicks, deactivate-on events, API calls).
			 * el: the element, active: its new state, opener: the clicked [data-varz] element (remembered while open).
			 * Only attributes present in the markup are updated - nothing is added:
			 * - aria-expanded on buttons with aria-controls="{el id}", on the opener and on [data-varz] buttons that
			 *   are direct children of el and toggle / activate their 'parent' (accordion, dropdown)
			 * - aria-selected / aria-pressed on el itself (tabs, toggle buttons); tabs: tabindex 0 / -1
			 * Opt-in attributes on el:
			 * - data-vz-focus: focus moves in when it opens - value = selector inside el, empty = the first form
			 *   field, else the first focusable element; focus returns to the opener when it closes
			 * - data-vz-trap: Tab / Shift+Tab stay inside while it is open (dialogs, panels)
			 * - data-vz-lock: no page scroll while it is open (html.vz-lock + overflow:hidden)
			 */
			a11y: function (el, active, opener) {
				var A = varz.activator;
				var state = active ? 'true' : 'false';
				if (active && opener) {
					el.vzOpener = opener;
				}
				opener = el.vzOpener;
				var buttons = [];
				if (el.id && window.CSS && CSS.escape) {
					buttons.push.apply(buttons, document.querySelectorAll('[aria-controls~="' + CSS.escape(el.id) + '"][aria-expanded]'));
				}
				if (opener && opener !== el && opener.hasAttribute('aria-expanded')) {
					buttons.push(opener);
				}
				Array.prototype.forEach.call(el.children, function (child) {
					var targets = (child.dataset.vzToggle || '') + ',' + (child.dataset.vzActivate || '');
					if (child.hasAttribute('data-varz') && child.hasAttribute('aria-expanded') && targets.split(',').indexOf('parent') > -1) {
						buttons.push(child);
					}
				});
				buttons.forEach(function (b) {
					b.setAttribute('aria-expanded', state);
				});
				['aria-selected', 'aria-pressed'].forEach(function (name) {
					if (el.hasAttribute(name)) {
						el.setAttribute(name, state);
					}
				});
				// tabs: only the selected tab is in the Tab order (arrow keys move between tabs, see varz.keys)
				if (el.getAttribute('role') === 'tab' && el.hasAttribute('aria-selected')) {
					el.setAttribute('tabindex', active ? '0' : '-1');
				}

				// it closed with the focus on something inside that is hidden now (a dropdown's link): back to the opener
				var focused = document.activeElement;
				if (!active && opener && opener.focus && focused !== opener && el.contains(focused) && !varz.util.shown(focused)) {
					varz.util.focus(opener);
				}

				if (!el.hasAttribute('data-vz-focus') && !el.hasAttribute('data-vz-trap') && !el.hasAttribute('data-vz-lock')) {
					return;
				}
				var i = A.opened.indexOf(el);
				if (active && i < 0) {
					A.opened.push(el);
				} else if (!active && i > -1) {
					A.opened.splice(i, 1);
				}
				var lock = A.opened.some(function (o) {
					return o.hasAttribute('data-vz-lock');
				});
				document.documentElement.classList.toggle('vz-lock', lock);
				document.documentElement.style.overflow = lock ? 'hidden' : '';

				if (!el.hasAttribute('data-vz-focus')) {
					return;
				}
				if (active) {
					// an element shown by a visibility / opacity transition cannot take focus at once - next frames
					var tries = 0;
					var focusIn = function () {
						var want = el.getAttribute('data-vz-focus');
						var target = want ? el.querySelector(want) : null;
						if (!target) {
							var items = varz.util.focusable(el);
							target =
								items.filter(function (f) {
									return /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName);
								})[0] || items[0];
						}
						if (target) {
							varz.util.focus(target);
						}
						// until the target has it - focus already inside is not enough when the trigger itself is
						// inside the element (a burger in the menu wrapper it opens)
						var done = target ? document.activeElement === target : el.contains(document.activeElement);
						if (!done && ++tries < 20 && A.opened.indexOf(el) > -1) {
							window.requestAnimationFrame(focusIn);
						}
					};
					window.requestAnimationFrame(focusIn);
				} else if (opener && opener.focus && (el.contains(document.activeElement) || document.activeElement === document.body)) {
					varz.util.focus(opener);
				}
			},

			initDocument: function () {
				var A = varz.activator;
				if (A.inited) {
					return;
				}
				A.inited = true;

				// triggers
				document.addEventListener('click', function (e) {
					var el = e.target.closest && e.target.closest('[data-varz]');
					if (!el) {
						return;
					}
					var data = el.dataset;
					var list = function (value) {
						return value ? value.split(',') : [];
					};
					if (data.vzPrevent !== undefined) {
						e.preventDefault();
					}
					var deactivateOn = list(data.vzDeactivateOn);
					var selector = data.vzSelector || '';
					// a flag: present without a value or with any value but "false"
					var preventActivate =
						data.vzSelfDeactivation !== undefined &&
						data.vzSelfDeactivation !== 'false' &&
						(el.classList.contains(varz.className) || el.parentElement.classList.contains(varz.className));
					// deactivate first, then toggle, finally activate
					if (data.vzDeactivate) {
						A.toggle(el, list(data.vzDeactivate), 'deactivate', varz.className, selector, deactivateOn);
					}
					if (data.vzToggle) {
						A.toggle(el, list(data.vzToggle), 'toggle', varz.className, selector, deactivateOn);
					}
					if (data.vzActivate && !preventActivate) {
						A.toggle(el, list(data.vzActivate), 'activate', varz.className, selector, deactivateOn);
					}
				});

				// deactivate-on: a click outside the open elements (and outside the trigger that opened them -
				// it handles its own click)
				document.addEventListener(
					'click',
					function (e) {
						A.close('click', function (group) {
							var inside = group.els.some(function (el) {
								return el.contains(e.target);
							});
							return !inside && !(group.opener && group.opener.contains(e.target));
						});
					},
					true
				);
				// deactivate-on: focusout - the focus moved outside the open elements and the trigger that opened them
				document.addEventListener(
					'focusin',
					function (e) {
						A.close('focusout', function (group) {
							var inside = group.els.some(function (el) {
								return el.contains(e.target);
							});
							return !inside && !(group.opener && group.opener.contains(e.target));
						});
					},
					true
				);
				// Esc: the last opened first (a dropdown inside a panel, then the panel)
				document.addEventListener(
					'keyup',
					function (e) {
						if (e.key === 'Escape') {
							A.close('esc', null, true);
						}
					},
					true
				);
				// the page scrolls (not a scroll inside an element)
				document.addEventListener(
					'scroll',
					function (e) {
						if (e.target === document) {
							A.close('scroll');
						}
					},
					{ capture: true, passive: true }
				);
				// the viewport width changes (height changes - a mobile address bar - do not count)
				window.addEventListener(
					'resize',
					function () {
						A.close('resize', function (group) {
							return window.innerWidth !== group.width;
						});
					},
					{ passive: true }
				);

				// data-vz-trap: Tab / Shift+Tab loop inside the last opened trap
				document.addEventListener('keydown', function (e) {
					if (e.key !== 'Tab') {
						return;
					}
					var traps = A.opened.filter(function (o) {
						return o.hasAttribute('data-vz-trap');
					});
					var box = traps[traps.length - 1];
					var items = box ? varz.util.focusable(box) : [];
					if (!items.length) {
						return;
					}
					var first = items[0];
					var last = items[items.length - 1];
					var outside = !box.contains(document.activeElement);
					if (e.shiftKey && (outside || document.activeElement === first)) {
						e.preventDefault();
						varz.util.focus(last);
					} else if (!e.shiftKey && (outside || document.activeElement === last)) {
						e.preventDefault();
						varz.util.focus(first);
					}
				});
			},
		};

varz.activator.initDocument();

/* ---------- scroll ---------- */

/**
 * .vz from the scroll position instead of a click (no data-varz needed):
 * - data-vz-event="inview": .vz while the element is in the viewport (reveal animations: --o:0;--vz-o:1)
 *     data-vz-once - keep .vz after the first time
 *     data-vz-threshold - visible part needed, 0-1 (default 0.15; a taller element - that part of the viewport)
 * - data-vz-event="scrolled": .vz once the page is scrolled more than data-vz-offset px (default 100):
 *     back to top button, shrinking sticky header
 * - data-vz-event="spy": on a navigation - .vz on the link (a[href^="#"]) of the current section, the last one
 *     whose top passed data-vz-offset px from the viewport top (default 100 - e.g. a sticky header height);
 *     aria-current is updated ("location" / "false") when the links have it
 * data-vz-activate + data-vz-selector (the same values as for clicks) put .vz on other elements instead.
 */
varz.scroll = varz.scroll
	? varz.scroll
	: {
			inited: false,
			ticking: false,
			scrolled: [],
			spies: [],

			/** .vz on the element or its data-vz-activate targets */
			set: function (el, on) {
				var data = el.dataset;
				var targets = data.vzActivate
					? varz.activator.getElementsArrayToToggle(el, data.vzActivate.split(','), data.vzSelector || '', 'toggle')
					: [el];
				targets = targets.filter(function (t) {
					return t.classList.contains(varz.className) !== on;
				});
				if (targets.length) {
					varz.activator.toggleElementsArray(targets, on ? 'activate' : 'deactivate');
				}
			},

			/** finds the scroll elements (also those added later) - inview ones get an IntersectionObserver each */
			scan: function () {
				var S = varz.scroll;
				var U = varz.util;
				S.scrolled = Array.prototype.slice.call(document.querySelectorAll('[data-vz-event~="scrolled"]'));
				S.spies = Array.prototype.slice.call(document.querySelectorAll('[data-vz-event~="spy"]'));
				document.querySelectorAll('[data-vz-event~="inview"]').forEach(function (el) {
					if (el.vzObserved) {
						return;
					}
					el.vzObserved = true;
					if (!('IntersectionObserver' in window)) {
						S.set(el, true);
						return;
					}
					var once = el.dataset.vzOnce !== undefined;
					var part = Math.min(1, Math.max(0, U.number(el.dataset.vzThreshold, 0.15)));
					var io = new IntersectionObserver(
						function (entries) {
							entries.forEach(function (entry) {
								var view = entry.rootBounds ? entry.rootBounds.height : window.innerHeight;
								var on = entry.isIntersecting && (entry.intersectionRatio >= part || entry.intersectionRect.height >= view * part);
								if (on) {
									S.set(el, true);
									if (once) {
										io.disconnect();
									}
								} else if (!once) {
									S.set(el, false);
								}
							});
						},
						{ threshold: [0, part, 0.25, 0.5, 0.75, 1] }
					);
					io.observe(el);
				});
			},

			/** scrolled + spy, once per frame */
			update: function () {
				var S = varz.scroll;
				var U = varz.util;
				var y = window.scrollY;
				S.scrolled.forEach(function (el) {
					var on = y > U.number(el.dataset.vzOffset, 100);
					if (on !== el.vzScrolled) {
						el.vzScrolled = on;
						S.set(el, on);
					}
				});
				if (!S.spies.length) {
					return;
				}
				var bottom = window.innerHeight + y >= document.documentElement.scrollHeight - 2;
				S.spies.forEach(function (nav) {
					var offset = U.number(nav.dataset.vzOffset, 100);
					var current = null;
					var best = -Infinity;
					var links = Array.prototype.slice.call(nav.querySelectorAll('a[href^="#"]'));
					links.forEach(function (a) {
						var id = decodeURIComponent(a.getAttribute('href').slice(1));
						var section = id && document.getElementById(id);
						if (!section) {
							return;
						}
						var top = section.getBoundingClientRect().top;
						// at the page bottom the last visible section counts, even if it never reaches the offset
						if ((top <= offset + 1 || (bottom && top < window.innerHeight)) && top > best) {
							best = top;
							current = a;
						}
					});
					links.forEach(function (a) {
						var on = a === current;
						if (on !== a.classList.contains(varz.className)) {
							varz.activator.toggleElementsArray([a], on ? 'activate' : 'deactivate');
						}
						if (a.hasAttribute('aria-current')) {
							a.setAttribute('aria-current', on ? 'location' : 'false');
						}
					});
				});
			},

			init: function () {
				var S = varz.scroll;
				if (S.inited) {
					return;
				}
				S.inited = true;
				var frame = function () {
					if (S.ticking) {
						return;
					}
					S.ticking = true;
					window.requestAnimationFrame(function () {
						S.ticking = false;
						S.update();
					});
				};
				varz.util.ready(function () {
					S.scan();
					S.update();
					window.addEventListener('scroll', frame, { passive: true });
					window.addEventListener('resize', frame, { passive: true });
					varz.util.onAdded(function () {
						S.scan();
						frame();
					});
				});
			},
		};

varz.scroll.init();

/* ---------- keyboard ---------- */

/**
 * Arrow keys between the items of a group (WAI-ARIA tabs / toolbar pattern):
 * - role="tablist": automatic - ←/→ (and ↑/↓), Home, End move to a tab and select it (click);
 *   only the selected tab is in the Tab order (tabindex 0 / -1)
 * - role="menu" / "menubar": automatic - the arrow keys, Home and End move between the [role^="menuitem"]
 *   items, a letter moves to the next item starting with it (open the menu with data-vz-focus="[role=menuitem]"
 *   on it, close it with data-vz-deactivate-on="esc,click" on its button)
 * - data-vz-keys on any other group (toolbar, segmented buttons): the same keys move focus only;
 *   value = selector of the items (default: buttons and links inside)
 */
varz.keys = varz.keys
	? varz.keys
	: {
			inited: false,

			/** the groups the keys work in */
			groups: '[role="tablist"],[role="menu"],[role="menubar"],[data-vz-keys]',

			items: function (group) {
				var role = group.getAttribute('role');
				var selector =
					group.getAttribute('data-vz-keys') ||
					(role === 'tablist' ? '[role="tab"]' : /^menu/.test(role || '') ? '[role^="menuitem"]' : 'button,a[href]');
				return Array.prototype.filter.call(group.querySelectorAll(selector), function (el) {
					return (
						!el.disabled &&
						el.getAttribute('aria-disabled') !== 'true' &&
						el.closest(varz.keys.groups) === group &&
						(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
					);
				});
			},

			/** tablists: the selected tab (else the first) gets tabindex 0, the others -1 */
			scan: function () {
				document.querySelectorAll('[role="tablist"]').forEach(function (group) {
					if (group.vzKeys) {
						return;
					}
					group.vzKeys = true;
					var tabs = varz.keys.items(group);
					var selected =
						tabs.filter(function (t) {
							return t.getAttribute('aria-selected') === 'true';
						})[0] || tabs[0];
					tabs.forEach(function (t) {
						t.setAttribute('tabindex', t === selected ? '0' : '-1');
					});
				});
			},

			init: function () {
				var K = varz.keys;
				if (K.inited) {
					return;
				}
				K.inited = true;
				document.addEventListener('keydown', function (e) {
					var moves = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: 'first', End: 'last' };
					if (e.altKey || e.ctrlKey || e.metaKey || !e.target.closest) {
						return;
					}
					var group = e.target.closest(K.groups);
					if (!group || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) {
						return;
					}
					var menu = /^menu/.test(group.getAttribute('role') || '');
					// menus: a letter - the next item whose text starts with it
					var letter = menu && e.key.length === 1 && e.key !== ' ' ? e.key.toLowerCase() : '';
					if (!(e.key in moves) && !letter) {
						return;
					}
					var items = K.items(group);
					var i = items.indexOf(e.target);
					if (i < 0) {
						return;
					}
					var n;
					if (letter) {
						for (var k = 1; k <= items.length; k++) {
							var item = items[(i + k) % items.length];
							if (item.textContent.trim().toLowerCase().indexOf(letter) === 0) {
								n = (i + k) % items.length;
								break;
							}
						}
						if (n === undefined) {
							return;
						}
					} else {
						var move = moves[e.key];
						n = move === 'first' ? 0 : move === 'last' ? items.length - 1 : (i + move + items.length) % items.length;
					}
					e.preventDefault();
					varz.util.focus(items[n]);
					if (group.getAttribute('role') === 'tablist' && items[n].getAttribute('aria-selected') !== 'true') {
						items[n].click();
					}
				});
				varz.util.ready(function () {
					K.scan();
					varz.util.onAdded(K.scan);
				});
			},
		};

varz.keys.init();

/* ---------- sizes ---------- */

/**
 * data-vz-size="--name": the element's height in px as a CSS variable on <html> - var(--name) anywhere,
 * kept up to date while it changes (ResizeObserver): room under a sticky or transparent header,
 * scroll-padding-top, offsets. data-vz-size="--name width" for the width.
 * Use it with a fallback for the moment before the script runs: --mbs:calc(-1 * var(--name, 80px)).
 */
varz.size = varz.size
	? varz.size
	: {
			inited: false,
			observer: null,
			seen: [],

			/**
			 * writes the size of one element - its layout box (transforms are left out: a scale / slide
			 * animation does not change the value, a height transition is followed frame by frame) - in whole
			 * pixels, only when it changed: a variable on <html> restyles the whole page
			 */
			set: function (el, entry) {
				var parts = (el.getAttribute('data-vz-size') || '').trim().split(/\s+/);
				if (parts[0].indexOf('--') !== 0 || !el.isConnected) {
					return;
				}
				var width = parts[1] === 'width';
				var box = entry && entry.borderBoxSize && entry.borderBoxSize[0];
				var value = Math.round(box ? (width ? box.inlineSize : box.blockSize) : width ? el.offsetWidth : el.offsetHeight) + 'px';
				var root = document.documentElement.style;
				if (root.getPropertyValue(parts[0]) !== value) {
					root.setProperty(parts[0], value);
				}
			},

			/** new data-vz-size elements: measured and observed */
			scan: function () {
				var Z = varz.size;
				Array.prototype.forEach.call(document.querySelectorAll('[data-vz-size]'), function (el) {
					if (Z.seen.indexOf(el) > -1) {
						return;
					}
					Z.seen.push(el);
					// the observer reports the size at once when it starts observing
					if (Z.observer) {
						Z.observer.observe(el);
					} else {
						Z.set(el);
					}
				});
			},

			init: function () {
				var Z = varz.size;
				if (Z.inited) {
					return;
				}
				Z.inited = true;
				if ('ResizeObserver' in window) {
					Z.observer = new ResizeObserver(function (entries) {
						entries.forEach(function (entry) {
							Z.set(entry.target, entry);
						});
					});
				} else {
					window.addEventListener(
						'resize',
						function () {
							Z.seen.forEach(function (el) {
								Z.set(el);
							});
						},
						{ passive: true }
					);
				}
				varz.util.ready(function () {
					Z.scan();
					varz.util.onAdded(Z.scan);
				});
			},
		};

varz.size.init();

/* ---------- theme, details, dialog, fit ---------- */

/**
 * THEME: a light / dark switch - data-vz-theme on a button: empty = toggle, "light" / "dark" / "auto" = that one.
 *   Sets <html data-theme> (varz.css: light or dark colors whatever the system setting; "auto" removes it),
 *   remembers it (localStorage "varz-theme"), aria-pressed="true" on the toggles while dark.
 *   No flash on load - put this in <head> before the CSS:
 *   <script>try{var t=localStorage.getItem('varz-theme');t&&document.documentElement.setAttribute('data-theme',t)}catch(e){}</script>
 * DETAILS: <details> gets .vz while open - style it with the VARZ state props (--vz-*, --p-vz-*);
 *   <details name="group"> makes an accordion of them, no JavaScript.
 * DIALOG: data-vz-dialog="#id" on a button opens that native <dialog> as a modal (focus inside, Esc closes,
 *   focus back, the page behind is inert); .vz on it while open, the page does not scroll; a click on the
 *   backdrop closes it unless the dialog has data-vz-static; data-vz-close on any button inside closes it.
 *   The backdrop color: --vz-backdrop (varz.css).
 * FIT: data-vz-fit on a popup, tooltip, dropdown - kept inside the window when it opens:
 *   - when: it gets .vz, or its parent does (the parent opens, the child shows: --p-vz-*); data-vz-fit="hover"
 *     also when its parent is hovered or focused (CSS dropdowns and tooltips: --p-hov-*, --p-fwi-*)
 *   - flip: data-vz-flip-x / data-vz-flip-y - VARZ styles added to its own when it sticks out of the window on the
 *     left or right / top or bottom: the other side for it, e.g. data-vz-flip-x="--l:auto;--r:100%;" (written like
 *     its style attribute - the hover state too: --p-hov-l:auto;--p-hov-r:32px;). Kept when the flipped box sticks
 *     out less. Elements inside with their own data-vz-flip-x / -y (a tooltip's corner) follow; data-vz-flipped="x",
 *     "y" or "xy" is on it while flipped (CSS: [data-vz-flipped] - mirror an arrow).
 *   - shift: what still sticks out is moved back in (the CSS translate property - your transform stays)
 *   Measured from its own styles every time it opens - a resized window and a scrolled page count.
 */
varz.ui = varz.ui
	? varz.ui
	: {
			inited: false,
			storageKey: 'varz-theme',

			/** the scheme in use: the data-theme value or the system setting */
			dark: function () {
				var chosen = document.documentElement.getAttribute('data-theme');
				return chosen ? chosen === 'dark' : !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
			},

			/** light | dark | auto */
			theme: function (value) {
				var root = document.documentElement;
				if (value === 'light' || value === 'dark') {
					root.setAttribute('data-theme', value);
				} else {
					root.removeAttribute('data-theme');
				}
				try {
					if (value === 'light' || value === 'dark') {
						localStorage.setItem(varz.ui.storageKey, value);
					} else {
						localStorage.removeItem(varz.ui.storageKey);
					}
				} catch (e) {}
				varz.ui.syncTheme();
			},

			syncTheme: function () {
				var dark = varz.ui.dark();
				document.querySelectorAll('[data-vz-theme]').forEach(function (button) {
					var value = button.getAttribute('data-vz-theme');
					var pressed = value ? value === (document.documentElement.getAttribute('data-theme') || 'auto') : dark;
					button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
				});
			},

			/** native modal dialog */
			openDialog: function (dialog, opener) {
				if (!dialog || dialog.open || !dialog.showModal) {
					return;
				}
				dialog.vzOpener = opener || null;
				dialog.vzUi = true;
				dialog.showModal();
				dialog.classList.add(varz.className);
				document.documentElement.style.overflow = 'hidden';
				if (opener && opener.hasAttribute('aria-expanded')) {
					opener.setAttribute('aria-expanded', 'true');
				}
				dialog.dispatchEvent(new Event('varz-activated'));
			},

			/** keeps an opened element inside the window: flipped (data-vz-flip-x / -y), else shifted */
			fit: function (el) {
				// the element and the ones inside that follow its flip (not those of a nested data-vz-fit)
				var parts = [el].concat(
					Array.prototype.filter.call(el.querySelectorAll('[data-vz-flip-x],[data-vz-flip-y]'), function (part) {
						return part.closest('[data-vz-fit]') === el;
					})
				);
				// their own styles + the flips of the axes given ("", "x", "y", "xy")
				var apply = function (axes) {
					parts.forEach(function (part) {
						if (part.vzStyle === undefined) {
							part.vzStyle = (part.getAttribute('style') || '').replace(/;?\s*$/, ';');
						}
						var style = part.vzStyle;
						axes.split('').forEach(function (axis) {
							style += part.getAttribute('data-vz-flip-' + axis) || '';
						});
						part.setAttribute('style', style);
					});
					if (axes) {
						el.setAttribute('data-vz-flipped', axes);
					} else {
						el.removeAttribute('data-vz-flipped');
					}
				};
				var gap = 8;
				// how far the box sticks out of the window on an axis
				var out = function (r, axis) {
					var size = axis === 'x' ? document.documentElement.clientWidth : window.innerHeight;
					var start = axis === 'x' ? r.left : r.top;
					var end = axis === 'x' ? r.right : r.bottom;
					return Math.max(0, gap - start) + Math.max(0, end - (size - gap));
				};
				var run = function () {
					apply('');
					var r = el.getBoundingClientRect();
					if (!r.width && !r.height) {
						return false; // not shown (yet)
					}
					var axes = '';
					['x', 'y'].forEach(function (axis) {
						var before = out(r, axis);
						if (!before || !el.hasAttribute('data-vz-flip-' + axis)) {
							return;
						}
						apply(axes + axis);
						var flipped = el.getBoundingClientRect();
						if (out(flipped, axis) < before) {
							axes += axis;
							r = flipped;
						} else {
							apply(axes);
						}
					});
					var w = document.documentElement.clientWidth;
					var h = window.innerHeight;
					var dx = r.right > w - gap ? w - gap - r.right : 0;
					var dy = r.bottom > h - gap ? h - gap - r.bottom : 0;
					dx = r.left + dx < gap ? gap - r.left : dx;
					dy = r.top + dy < gap ? gap - r.top : dy;
					if (dx || dy) {
						el.style.translate = Math.round(dx) + 'px ' + Math.round(dy) + 'px';
					}
					return true;
				};
				if (!run()) {
					window.requestAnimationFrame(run);
				}
			},

			/** the data-vz-fit elements an element opens: itself, its children */
			fitOpened: function (el) {
				if (!el.hasAttribute) {
					return;
				}
				if (el.hasAttribute('data-vz-fit')) {
					varz.ui.fit(el);
				}
				el.querySelectorAll(':scope > [data-vz-fit]').forEach(varz.ui.fit);
			},

			init: function () {
				var UI = varz.ui;
				if (UI.inited) {
					return;
				}
				UI.inited = true;
				// the remembered theme, if the <head> snippet did not set it already
				try {
					var saved = localStorage.getItem(UI.storageKey);
					if (saved && !document.documentElement.hasAttribute('data-theme')) {
						document.documentElement.setAttribute('data-theme', saved);
					}
				} catch (e) {}

				// anything closed (popup, panel, tab, accordion, slide, dialog): its media stops (capture: no bubbling)
				document.addEventListener(
					'varz-deactivated',
					function (e) {
						varz.media.pause(e.target);
					},
					true
				);

				document.addEventListener('click', function (e) {
					var t = e.target.closest ? e.target : null;
					if (!t) {
						return;
					}
					var themeButton = t.closest('[data-vz-theme]');
					if (themeButton) {
						var value = themeButton.getAttribute('data-vz-theme');
						UI.theme(value || (UI.dark() ? 'light' : 'dark'));
					}
					var opener = t.closest('[data-vz-dialog]');
					if (opener) {
						e.preventDefault();
						UI.openDialog(document.querySelector(opener.getAttribute('data-vz-dialog')), opener);
					}
					var closer = t.closest('[data-vz-close]');
					var dialog = closer && closer.closest('dialog');
					if (dialog) {
						dialog.close();
					}
					// the backdrop: the click lands on the dialog itself, outside its box
					if (t.tagName === 'DIALOG' && t.open && t.vzUi && !t.hasAttribute('data-vz-static')) {
						var r = t.getBoundingClientRect();
						if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
							t.close();
						}
					}
				});
				// a dialog closed any way (Esc, form method="dialog", .close())
				document.addEventListener(
					'close',
					function (e) {
						var dialog = e.target;
						// only dialogs opened here (the lightbox has its own)
						if (dialog.tagName !== 'DIALOG' || !dialog.vzUi) {
							return;
						}
						dialog.vzUi = false;
						dialog.classList.remove(varz.className);
						if (!document.querySelector('dialog[open]')) {
							document.documentElement.style.overflow = '';
						}
						if (dialog.vzOpener && dialog.vzOpener.hasAttribute('aria-expanded')) {
							dialog.vzOpener.setAttribute('aria-expanded', 'false');
						}
						dialog.dispatchEvent(new Event('varz-deactivated'));
					},
					true
				);
				// <details>: .vz while open (toggle does not bubble - capture)
				document.addEventListener(
					'toggle',
					function (e) {
						if (e.target.tagName === 'DETAILS') {
							e.target.classList.toggle(varz.className, e.target.open);
						}
					},
					true
				);
				// data-vz-fit: kept in the window when it opens - on .vz (itself or its parent)
				document.addEventListener(
					'varz-activated',
					function (e) {
						UI.fitOpened(e.target);
					},
					true
				);
				// data-vz-fit="hover": when its parent is hovered or focused (once per parent until it changes,
				// the page scrolls or the window is resized)
				var hovered = null;
				var onHover = function (e) {
					var holder = null;
					try {
						holder = e.target.closest ? e.target.closest(':has(> [data-vz-fit="hover"])') : null;
					} catch (err) {
						return; // no :has() - clicks only
					}
					if (holder && holder !== hovered) {
						hovered = holder;
						holder.querySelectorAll(':scope > [data-vz-fit="hover"]').forEach(UI.fit);
					}
				};
				var moved = function () {
					hovered = null;
				};
				document.addEventListener('mouseover', onHover);
				document.addEventListener('focusin', onHover);
				window.addEventListener('scroll', moved, { passive: true });
				window.addEventListener('resize', moved);
				if (window.matchMedia) {
					var mq = window.matchMedia('(prefers-color-scheme: dark)');
					mq.addEventListener && mq.addEventListener('change', UI.syncTheme);
				}
				var scan = function () {
					document.querySelectorAll('details[open]').forEach(function (d) {
						d.classList.add(varz.className);
					});
					UI.syncTheme();
				};
				varz.util.ready(function () {
					scan();
					varz.util.onAdded(scan);
				});
			},
		};

varz.ui.init();
