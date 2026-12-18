// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

export const $doc = document
export const $nav = document.querySelector('nav')
export const $win = window
export const $body = document.body
export const $main = document.querySelector('main')
export const $pane = document.querySelector('[data-pane]')
export const $aside = document.querySelector('aside')

/** Functions ****************************************************************/

export function css(css) {
  document.head.insertAdjacentHTML(
    'beforeend',
    `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`)
}

export function html(x) {
  const t = $doc.createElement('template')
  t.innerHTML = x.trim()
  return t.content.children
}

//EOF
