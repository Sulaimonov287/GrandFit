/**
 * Translates the rendered page in place: text nodes and a few attributes.
 *
 * Safe with React: we only change `nodeValue` / attribute values (never add or remove
 * nodes), and remember the original text. When React later writes a new value the
 * observer sees it, stores it as the new original and translates it again.
 * Elements inside [translate="no"] or .notranslate (chat messages, AI answers,
 * inputs) are never touched.
 */
import { getLang, onLangChange, translate } from './index'

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt']
const SKIP = '[translate="no"], .notranslate, script, style, textarea, code, pre'
const textState = new WeakMap() // Text -> { orig, out }
const attrState = new WeakMap() // Element -> Map(attr -> { orig, out })

function skipped(el) {
  return !el || el.closest(SKIP) !== null
}

function doText(node) {
  if (skipped(node.parentElement)) return
  const value = node.nodeValue
  const st = textState.get(node)
  const orig = st && value === st.out ? st.orig : value // our own value -> keep the original
  const out = translate(orig, getLang())
  textState.set(node, { orig, out })
  if (out !== value) node.nodeValue = out
}

function doAttr(el, name) {
  const value = el.getAttribute(name)
  if (value == null || skipped(el)) return
  let map = attrState.get(el)
  if (!map) attrState.set(el, (map = new Map()))
  const st = map.get(name)
  const orig = st && value === st.out ? st.orig : value
  const out = translate(orig, getLang())
  map.set(name, { orig, out })
  if (out !== value) el.setAttribute(name, out)
}

function walk(root) {
  if (root.nodeType === Node.TEXT_NODE) return doText(root)
  if (root.nodeType !== Node.ELEMENT_NODE) return
  if (skipped(root)) return
  ATTRS.forEach((a) => root.hasAttribute(a) && doAttr(root, a))
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n = it.nextNode(); n; n = it.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) doText(n)
    else ATTRS.forEach((a) => n.hasAttribute(a) && doAttr(n, a))
  }
}

let titleOrig = null
function doTitle() {
  const cur = document.title
  if (titleOrig === null || cur !== translate(titleOrig)) titleOrig = cur
  const out = translate(titleOrig)
  if (out !== cur) document.title = out
}

let started = false
export function startDomTranslation() {
  if (started) return
  started = true
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'characterData') doText(m.target)
      else if (m.type === 'attributes') doAttr(m.target, m.attributeName)
      else m.addedNodes.forEach(walk)
    }
  })
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
  const titleEl = document.querySelector('title')
  if (titleEl) new MutationObserver(doTitle).observe(titleEl, { childList: true, characterData: true, subtree: true })
  walk(document.body)
  doTitle()
  onLangChange(() => {
    walk(document.body)
    doTitle()
  })
}
