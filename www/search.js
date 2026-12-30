// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Insert search field into the note menu. On search, hide non-matching menu
// items by adding the 'hidden' attribute.

import { css, html } from './shared.js'
import localNotes from './localnotes.js'

const $nav = document.querySelector('nav')
const [$input] =
  html(`<input type=search enterkeyhint=search placeholder="Search…">`)

const ctx = document.createElement('canvas').getContext('2d')

/** Functions ****************************************************************/

// Hide search icon when text gets long enough to run over it.
function update() {
  const s = getComputedStyle($input)
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
  ctx.font = s.font
  const textWidth = ctx.measureText($input.value).width + parseFloat(s.paddingLeft)
  const iconWidth = 24 + .5 * rem              // icon + right margin
  $input.classList.toggle('overlap', textWidth > $input.clientWidth - iconWidth)
}

async function search() {
  const regex = RegExp($input.value.trim(), 'i')
  const matchingIds = await localNotes.list(regex)
  for (const $item of $nav.children) {
    const itemId = $item.getAttribute('href')?.slice(4)   // strip '?id='
    $item.hidden = itemId && !matchingIds.has(itemId)
  }
}

/** Main *********************************************************************/

$nav?.prepend($input)

new ResizeObserver(update).observe($input)
$input.addEventListener('change', search)
$input.addEventListener('blur', search)
$input.addEventListener('input', update)

css(`
nav > input {
  --bkg: #0000;
  padding-left: .5rem; width: calc(100% - 40px);
  background: url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"\
    width="24" height="24"><path d="m22 24-8-8 2-2 8 8zM16.1 9.4a6.7 6.7 0 1\
    0-13.4 0 6.7 6.7 0 0 0 13.4 0zm2.7 0A9.4 9.4 0 1 1 0 9.4a9.4 9.4 0 0 1\
    18.8 0z" fill="%23888"/></svg>') no-repeat right .5rem center / 24px 24px,
    var(--bkg);
  font: inherit;
  &.overlap { background-image: none }
  &:not(:placeholder-shown) { outline: 1px solid #888; outline-offset: -1px; --bkg: #8882 }
}`)

//EOF
