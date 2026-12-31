// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

import htmlifyMarkdown from './htmlify-markdown.js'

export const $doc = document
export const $win = window
export const $body = document.body
export const $main = document.querySelector('main')
export const isMobile = matchMedia('(pointer: coarse)').matches
  && Math.min(screen.width, screen.height) < 600

/** Functions ****************************************************************/

export function css(css) {
  document.head.insertAdjacentHTML(
    'beforeend',
    `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`)
}

export function html(x) {
  const t = $doc.createElement('template')
  t.innerHTML = x.trim()
  return t.content.childNodes
}

// Return URL object if href points to Nimnote itself, otherwise null.
export function appUrl(href) {
  if (!URL.canParse(href, location.href)) { return null }
  const url = new URL(href, location.href)
  const path = x => x.pathname.replace(/\/index\.html$/, '/')
  return url.origin === location.origin && path(url) === path(location)
    ? url : null
}

// Return note ID from link (<a>, URL or location), or null if none.
export function getLinkNoteId(link) {
  return new URLSearchParams(link?.search).get('id')
}

// Return the note menu link for the given note ID, or null.
export function getMenuItem(id) {
  return $body.querySelector(`nav [href="?id=${id}"]`)
}

// True if a modifier key was held (such clicks are left to the browser).
export function hasQualifierKey({ metaKey, ctrlKey, shiftKey, altKey }) {
  return (metaKey || ctrlKey || shiftKey || altKey) ? true : false
}

function openExternalLinksInNewTab($el) {
  for (const $a of $el.querySelectorAll('a[href]')) {
    const href = $a.getAttribute('href')
    if (appUrl(href) || !URL.canParse(href, location.href) ||
        !/^https?:$/.test(new URL(href, location.href).protocol)) { continue }
    $a.target = '_blank'
    $a.rel = 'noopener noreferrer'
  }
}

// Render markdown into element.
export function renderMarkdown($el, markdown, caret) {
  $el.replaceChildren(...htmlifyMarkdown(markdown, caret))
  openExternalLinksInNewTab($el)
  return $el
}

//EOF
