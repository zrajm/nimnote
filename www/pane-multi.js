// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Multi-pane handling (optional module). This handles creation/deletion and
// dragging of multiple panes. If this module is not imported, everything
// should work just fine, except that you'll only get a single note pane.
//
// This module treats any element with a [data-pane] attribute as a pane, and
// only moves it around, or sets classes and attributes on it. Anything to do
// with the content of a pane is handled by 'pane-base.js'.
//
// A new pane is created by dragging a menu item outside the menu. Panes can be
// moved around by shift-dragging. Shift-dragging a pane onto the note menu
// removes the pane. Panes can also be moved to another browser window.
//
// One pane is always active (when loading/creating a note, they show up in the
// active pane). Optionally the active pane may also be focused (but another
// element, such as the search field, may be focused instead). When a pane is
// focused, it also becomes the active pane. The active pane has a light gray
// border, unless it is also focused in which case it has an accent colored
// border.

import { css, html, $doc, $main } from './shared.js'
import {
  createPane, getNoteId, getPaneMode, loadPane, refreshPane, savePane,
  selectPane,
} from './pane-base.js'
import localNotes from './localnotes.js'

const $nav = document.querySelector('nav')
const MIME = 'text/x-note-id'
const PANE_MIME = 'text/x-pane-mode'           // only set when dragging a pane
let $moving = null                             // pane currently being dragged
let target = null                              // drag target: { $pane, side }
let $focused = null                            // focused element before drag
let $wasActive = null                          // active pane before drag
let dragging = false                           // true between dragstart/dragend

const [$hint] = html('<div class="drop-hint" hidden>') // drag hint
let $activePane = $main.querySelector('[data-pane]')

/** Functions ****************************************************************/

// Make $pane the active (and selected) pane.
function activate($pane) {
  $activePane?.classList.remove('active')
  $pane.classList.add('active')
  $activePane = $pane
  selectPane($pane)
}

// Refresh all panes showing a saved (or synced) note.
function refreshAllPanes(note) {
  for (const $pane of $main.querySelectorAll('[data-pane]')) {
    selectPane($pane)
    refreshPane(note)
  }
  selectPane($activePane)
}

function hideHint() {
  $hint.hidden = true
  target = null
}

function showHint(rect, side) {
  Object.assign($hint.style, {
    left  : rect.left   + 'px',
    top   : rect.top    + 'px',
    width : rect.width  + 'px',
    height: rect.height + 'px',
  })
  $hint.dataset.side = side || ''
  $hint.hidden = false
}

function distance(r, x, y) {
  return Math.hypot(
    Math.max(r.left - x, 0, x - r.right),
    Math.max(r.top  - y, 0, y - r.bottom))
}

function nearestPane(x, y) {
  let $best = null, bd = Infinity
  for (const $pane of $main.querySelectorAll('[data-pane]:not(.dragging)')) {
    const d = distance($pane.getBoundingClientRect(), x, y)
    if (d < bd) {
      bd = d
      $best = $pane
    }
  }
  return $best
}

function sideOf(r, x, y) {
  const fx = Math.min(Math.max((x - r.left) / r.width,  0), 1)
  const fy = Math.min(Math.max((y - r.top)  / r.height, 0), 1)
  const dx = Math.min(fx, 1 - fx)
  const dy = Math.min(fy, 1 - fy)
  return dx < dy ? (fx < .5 ? 'left' : 'right') : (fy < .5 ? 'top' : 'bottom')
}

function makeColumn($el) {
  const [$column] = html('<div class="col">')
  $column.append($el)
  return $column
}

function wrapWithColumn($el) {
  if ($el.parentElement.classList.contains('col')) { return }
  const [$column] = html('<div class="col">')
  $el.replaceWith($column)
  $column.append($el)
}

// True if the pane that the element $el is in, can be removed (by dropping it
// on the menu). The last pane is not removable.
function isRemovable($el) {
  return $moving && $el.closest?.('aside') &&
    $main.querySelectorAll('[data-pane]').length > 1
}

// True if a pane from another window is over the menu.
function isForeignRemoval({ target, dataTransfer }) {
  return !$moving && dataTransfer.types.includes(PANE_MIME) &&
    target.closest?.('aside')
}

// Save and remove pane. If it was active, activate the first remaining pane.
function removePane($pane) {
  selectPane($pane)
  savePane()                                   // flush unsaved edits
  const $col = $pane.parentElement
  $pane.remove()
  if (!$col.children.length) { $col.remove() }
  if ($pane === $activePane) {
    activate($main.querySelector('[data-pane]'))
  } else {
    selectPane($activePane)
  }
}

// Register note elements in menu as draggable.
function makeNoteMenuItemsDraggable() {
  $nav
    .querySelectorAll('a[data-id]:not([draggable])')
    .forEach($link => { $link.draggable = true })
}

// Remember focused element and active pane. (This runs before the browser
// moves focus to whatever was clicked).
function handleMousedown() {
  $focused = document.activeElement
  $wasActive = $activePane
}

// Drag has started: Mark previously focused element, and undo the 'active'
// change that the mousedown-focus may have caused.
function handleDragstart() {
  dragging = true
  if ($wasActive && $wasActive !== $activePane) { activate($wasActive) }
  $focused?.classList.add('focus')
}

// Update $activePane when a pane is focused.
function handlePaneFocus(event) {
  if (dragging) { return }
  const $pane = event.target.closest?.('[data-pane]')
  if ($pane) { activate($pane) }
}

// Initialize menu item dragging.
function handleMenuItemDragstart(event) {
  const $item = event.target.closest?.('a[data-id]')
  if (!$item) { return }
  $moving = null
  event.dataTransfer.setData(MIME, $item.dataset.id)
  event.dataTransfer.effectAllowed = 'copy'
}

// Set make pane draggable if shift is pressed, undraggable otherwise.
function handlePaneMousedown(event) {
  const $pane = event.target.closest?.('[data-pane]')
  if ($pane) { $pane.draggable = event.shiftKey }
}

// Initialize pane dragging.
function handlePaneDragstart(event) {
  const $pane = event.target.closest?.('[data-pane]')
  if (!$pane || !$pane.draggable) { return }
  $moving = $pane
  selectPane($pane)
  savePane()                                   // other window reads storage
  event.dataTransfer.setData(MIME, getNoteId() ?? '')
  event.dataTransfer.setData(PANE_MIME, getPaneMode())
  selectPane($activePane)
  event.dataTransfer.effectAllowed = 'move'
  setTimeout(() => $pane.classList.add('dragging'))
}

// Document-level: Works anywhere over <main>, even gaps and textareas.
function handleDragover(event) {
  if (!event.dataTransfer.types.includes(MIME)) { return }
  if (isRemovable(event.target) || isForeignRemoval(event)) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    return hideHint()
  }
  const mainRect = $main.getBoundingClientRect()
  if (event.clientX < mainRect.left || event.clientX > mainRect.right ||
      event.clientY < mainRect.top  || event.clientY > mainRect.bottom) {
    return hideHint()
  }
  const $pane = nearestPane(event.clientX, event.clientY)
  if (!$pane) {                                // empty main
    event.preventDefault()
    showHint(mainRect, '')
    target = { $pane: null, side: null }
    return
  }
  if ($pane === $moving) { return hideHint() } // can't drop on itself

  event.preventDefault()
  event.dataTransfer.dropEffect =
    event.dataTransfer.types.includes(PANE_MIME) ? 'move' : 'copy'
  const paneRect = $pane.getBoundingClientRect()
  const side = sideOf(paneRect, event.clientX, event.clientY)

  // left/right: highlight whole column; top/bottom: just the pane
  showHint(side === 'left' || side === 'right'
    ? $pane.parentElement.getBoundingClientRect() : paneRect, side)
  target = { $pane, side }
}

function handleDragleave(event) {
  if (!event.relatedTarget) { hideHint() }
}

function handleDragend(event) {
  hideHint()
  if ($moving) {
    $moving.draggable = false
    $moving.classList.remove('dragging')
    // $moving is still set here only if the drop was not in this window.
    if (event?.dataTransfer.dropEffect === 'move' &&
        $main.querySelectorAll('[data-pane]').length > 1) {
      removePane($moving)
    }
  }
  $moving = null
  $focused?.classList.remove('focus')
  $focused?.focus({ preventScroll: true })
  $focused = null
  dragging = false
}

function handleDrop(event) {
  if (isForeignRemoval(event)) {               // source window removes it
    event.preventDefault()
    return hideHint()
  }
  if (isRemovable(event.target)) {
    event.preventDefault()
    hideHint()
    removePane($moving)
    $moving = null
    handleDragend()         // removed node's dragend won't reach document
    return
  }
  if (!target) { return hideHint() }
  event.preventDefault()
  const { $pane, side } = target
  const id = event.dataTransfer.getData(MIME)
  hideHint()

  let $el = $moving, $oldCol = null
  if ($el) {
    $oldCol = $el.parentElement
    $el.draggable = false
    $el.classList.remove('dragging')
  } else {
    const mode = event.dataTransfer.getData(PANE_MIME)
    if (!id && !mode) { return }
    $el = createPane(mode)
    selectPane($el)
    loadPane(id || undefined)
    selectPane($activePane)
  }
  if (!$pane) {
    $main.append(makeColumn($el))
  } else if (side === 'left' || side === 'right') {
    $pane.parentElement[side === 'left' ? 'before' : 'after'](makeColumn($el))
  } else {
    $pane[side === 'top' ? 'before' : 'after']($el)
  }
  if ($oldCol && !$oldCol.children.length) { $oldCol.remove() }
  $moving = null
  if (!$oldCol) {  // new pane from menu: let your note-loading code fill it
    document.dispatchEvent(
      new CustomEvent('pane:open', { detail: { pane: $el, id } }))
  }
}

/** Main *********************************************************************/

$main.append($hint)

$main.querySelectorAll('& > [data-pane]').forEach(wrapWithColumn)
activate($activePane)                          // pane-base ensures one exists
localNotes.onChange(refreshAllPanes)

if ($nav) {
  makeNoteMenuItemsDraggable()
  new MutationObserver(makeNoteMenuItemsDraggable)
    .observe($nav, { childList: true })
}

$nav?.addEventListener('dragstart', handleMenuItemDragstart)
$main.addEventListener('focusin', handlePaneFocus)
$main.addEventListener('mousedown', handlePaneMousedown, true)
$main.addEventListener('dragstart', handlePaneDragstart)
document.addEventListener('dragstart', handleDragstart)
document.addEventListener('dragover', handleDragover)
document.addEventListener('dragleave', handleDragleave)
document.addEventListener('dragend', handleDragend)
document.addEventListener('drop', handleDrop)
document.addEventListener('mousedown', handleMousedown, true)

css(`
main { display: flex; flex-direction: row; gap: 1px; background: #8882 }
main > .col { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 1px }
main > .col > [data-pane] { flex: 1 1 0 }
.dragging { display: none }
main > .col:not(:has(> [data-pane]:not(.dragging))) { display: none }
.drop-hint {
  position: fixed; z-index: 99; pointer-events: none; box-sizing: border-box;
  border: 0 solid var(--acc1-bg);
  &[data-side=left]   { border-left-width:   8px }
  &[data-side=right]  { border-right-width:  8px }
  &[data-side=top]    { border-top-width:    8px }
  &[data-side=bottom] { border-bottom-width: 8px }
}`)

//EOF
