// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

export const $doc = document
export const $nav = document.querySelector('nav')
export const $body = document.body
export const $pane = document.querySelector('[data-pane]')
export const $aside = document.querySelector('aside')

const $dialog = $doc.querySelector('dialog')
const $msg    = $dialog.querySelector('#msg')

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

export function showError(errMsg) {
  const [$div] = html('<li>')
  $div.textContent = errMsg
  $msg.append($div)
  $dialog.showModal()
}

function handleDialogueClick(event) {
  if (event.target === $dialog || event.target.closest('button')) {
    $dialog.close()
  }
}

/** Main *********************************************************************/

$dialog.onclick = handleDialogueClick

$body.prepend($dialog)

//EOF
