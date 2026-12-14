// -*- mode: js; js-indent-level: 2; -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Insert search form into <nav>. On search, hide non-matching menu items by
// adding the 'hidden' attribute.

import { $nav, css, html } from './shared.js'
import localNotes from './localnotes.js'

const [$form] = html(`<form><input type=search name=q autocomplete=off placeholder=" ">`)

$nav.prepend($form)

// Hide the search icon when the text gets long enough to run under it.
const $q = $form.elements.q
const ctx = document.createElement('canvas').getContext('2d')
const update = () => {
  const s = getComputedStyle($q)
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
  ctx.font = s.font
  const textWidth = ctx.measureText($q.value).width + parseFloat(s.paddingLeft)
  const iconWidth = 24 + .5 * rem  // icon + right margin
  $q.classList.toggle('overlap', textWidth > $q.clientWidth - iconWidth)
}
$q.addEventListener('input', update)
new ResizeObserver(update).observe($q)

$form.addEventListener('submit', e => {
  e.preventDefault()
  const regex = RegExp($form.elements.q.value.trim(), 'i')
  localNotes.list(regex).then(noteIdSet => {
    for (const $a of $nav.children) {
      const menuItemId = $a.dataset.id
      $a.hidden = menuItemId && !noteIdSet.has(menuItemId)
    }
  })
})

const searchIcon = new URL('search.svg', import.meta.url).href
css(`
nav > form { padding: 0; display: flex }
input {
  flex: 1; border: 0;
  padding-left: .5rem; width: 100%;
  background: url('${searchIcon}') no-repeat right .5rem center / 24px 24px;
  font: inherit;
  &.overlap { background-image: none }
  &:not(:placeholder-shown) { background-color: #8883 }
}`)

//EOF
