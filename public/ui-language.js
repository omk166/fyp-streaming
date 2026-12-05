import { arabic } from './ui-language-ar.js';

const preferenceKey = 'fyp-ui-language';
const supported = new Set(['en', 'ar']);

export function getUiLanguage() {
  for (const storage of ['localStorage', 'sessionStorage']) {
    try {
      const language = window[storage].getItem(preferenceKey);
      if (supported.has(language)) return language;
    } catch {}
  }
  return null;
}

export function saveUiLanguage(language) {
  if (!supported.has(language)) return;
  for (const storage of ['localStorage', 'sessionStorage']) {
    try { window[storage].setItem(preferenceKey, language); } catch {}
  }
}

export function t(text, values = {}, language = globalThis.document?.documentElement.lang) {
  const translation = language === 'ar' && Object.hasOwn(arabic, text) ? arabic[text] : text;
  return translation.replace(/\{(\w+)\}/g, (placeholder, key) => Object.hasOwn(values, key) ? values[key] : placeholder);
}

export function applyUiLanguage(language = getUiLanguage() || 'en') {
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  if (language !== 'ar') return;

  // Translate the initial, authored UI before any session names or meeting content is rendered.
  const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return node.parentElement.closest('[lang]:not(html), script, style, #audioInfo, #debugPanel')
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });
  while (nodes.nextNode()) {
    const node = nodes.currentNode;
    const source = node.data.trim();
    if (source && Object.hasOwn(arabic, source)) node.data = node.data.replace(source, () => t(source));
  }

  for (const element of document.querySelectorAll('[aria-label], [title], [placeholder]')) {
    if (element.closest('[lang]:not(html), #audioInfo, #debugPanel')) continue;
    for (const attribute of ['aria-label', 'title', 'placeholder']) {
      if (element.hasAttribute(attribute)) element.setAttribute(attribute, t(element.getAttribute(attribute)));
    }
  }
  document.title = t(document.title);
}
