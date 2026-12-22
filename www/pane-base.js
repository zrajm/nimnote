// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Functions for handling an individual note pane. A pane is either in 'edit'
// or 'view' mode (in which the user either edits, or views the rendered
// markdown). Only one view is shown at a time. The subpanes are focusable, but
// the outer pane element is not. The last focused pane is '.active'.
//
// In the DOM each pane consists of a '[data-pane]' wrapping element, and
// subpane element for each mode ('.edit' and '.view').
//
//  <article data-pane="edit" tabindex="-1" data-id="..." class="active">
//    <textarea class="edit" placeholder="(empty)">...</textarea>
//    <div class="view" tabindex="0">...</div>
//  </article>

import { html, $main } from './shared.js'
import htmlifyMarkdown from './htmlify-markdown.js'
import localNotes from './localnotes.js'

const MOUSE_DRAG_PX = 8                        // movement counted as a drag
const AUTOSAVE_MS = 1000                       // typing pause before saving

let caret, downX, downY
const saveTimers = new Map()                   // pending save, per pane

/** Functions ****************************************************************/

// Returns 12 char (URL-safe, unpadded) base64 string (with 72 bit randomness).
// Character set is [a-zA-Z0-9_-] (= 6 bits per character).
function randomNoteId() {
  const b64url = { '+': '-', '/': '_' }
  return btoa(String.fromCharCode(
    ...crypto.getRandomValues(new Uint8Array(9))
  )).replace(/[+\/]/g, c => b64url[c])
}

// Returns <textarea class="edit"> with note source.
function editSubpane(markdown) {
  const [$tag] = html('<textarea class="edit" placeholder="(empty)">')
  $tag.value = markdown ?? ''
  return $tag
}

// Returns <div class="view"> with markdown rendered as HTML.
function viewSubpane(markdown) {
  const [$tag] = html(`<div class="view" tabindex="0">`)
  $tag.replaceChildren(...htmlifyMarkdown(markdown))
  return $tag
}

// Save note in pane as local note.
export async function savePane($pane) {
  const $textarea = $pane.querySelector('& > textarea')
  if (!$textarea) { return }
  return localNotes.update({
    id  : $pane.dataset.id,
    text: $textarea.value,
  })
}

// Load local note into pane. (Saves current note first.)
export async function loadPane($pane, noteId) {
  if (noteId == null || noteId === $pane.dataset.id) { return }
  await savePane($pane)                        // save previous note
  const note = await localNotes.get(noteId)
  if (!note) { return }
  $pane.replaceChildren(editSubpane(note.text), viewSubpane(note.text))
  $pane.dataset.id = note.id
  const $subpane = $pane.querySelector(`.${$pane.dataset.pane}`)
  $subpane?.focus()
  if ($subpane.matches('textarea')) { $subpane.setSelectionRange(0, 0) }
  $subpane.scrollTop = 0
}

// Clear pane, creating new note. (Saves current note first.)
export async function clearPane($pane) {
  await savePane($pane)                        // save previous note
  const note = await localNotes.update({ id: randomNoteId() })
  $pane.dataset.pane = 'edit'                  // switch to edit mode
  return loadPane($pane, note.id)
}

// Toggle pane edit/view mode. If offset is given, then scroll to that position
// in the text into view when transitioning edit -> view. (Other direction is
// not implemented.) Returns the currently shown subpane (useful for focusing).
function togglePaneMode($pane, offset) {
  const toEdit   = $pane.dataset.pane !== 'edit'// switch pane mode
  const paneMode = toEdit ? 'edit' : 'view'
  const noteText = $pane.querySelector('& > textarea')?.value
  const $view    = $pane.querySelector('& > .view')
  $pane.dataset.pane = paneMode
  $view.replaceChildren(...(                   // view subpane
    toEdit
      ? []                                     //   -> edit mode: clear it
      : htmlifyMarkdown(noteText, offset)      //   -> view mode: update it
  ))
  const $subpane = $pane.querySelector(`.${paneMode}`)
  return $subpane                              // current subpane
}

// On mousedown, 2nd click, store text cursor position (before word hiliting).
function handlePaneMousedown(event) {
  downX = event.clientX
  downY = event.clientY
  caret = event.detail === 2                   // on mousedown 2nd click
    ? event.target.selectionStart
    : null
}

function handlePaneDoubleClick({ target, clientX, clientY }) {
  // Ignore double-click-drag (e.g. extending the word selection).
  if (Math.hypot(clientX - downX, clientY - downY) > MOUSE_DRAG_PX) { return }
  const $pane    = target.closest('[data-pane]')
  const $subpane = togglePaneMode($pane, caret)
  $subpane.focus({ preventScroll: true })

  if ($pane.dataset.pane === 'edit') { return }

  // Jump to the position user clicked on in Markdown.
  if (caret != null) {
    const $anchor = $subpane.querySelector('[caret]')
    if (!$anchor) { return }
    const anchorBox = $anchor.getBoundingClientRect()
    $pane.scrollTo({
      top:  $pane.scrollTop  + anchorBox.top  - clientY,
      left: $pane.scrollLeft + anchorBox.left - clientX,
    })
  }
}

// (Re)start pane's autosave timer on every edit.
function handlePaneInput({ target }) {
  const $pane = target.closest('[data-pane]')
  if (!$pane) { return }
  clearTimeout(saveTimers.get($pane))
  saveTimers.set($pane, setTimeout(() => flushPane($pane), AUTOSAVE_MS))
}

// Save pane now, if it has a pending autosave.
function flushPane($pane) {
  if (!$pane || !saveTimers.has($pane)) { return }
  clearTimeout(saveTimers.get($pane))
  saveTimers.delete($pane)
  savePane($pane)
}

function flushAllPanes() {
  [...saveTimers.keys()].forEach(flushPane)
}

// Refresh every pane showing a saved (or synced) note.
function refreshPanes(note) {
  if (note.deleted) { return }
  for (const $pane of $main.querySelectorAll('[data-pane]')) {
    if ($pane.dataset.id !== note.id || saveTimers.has($pane)) { continue }
    const $textarea = $pane.querySelector('& > textarea')
    if (!$textarea || $textarea.value === note.text) { continue }
    $textarea.value = note.text
    if ($pane.dataset.pane === 'view') {
      $pane.querySelector('& > .view')
        .replaceChildren(...htmlifyMarkdown(note.text))
    }
  }
}

/** Main *********************************************************************/

$main.addEventListener('mousedown', handlePaneMousedown)
$main.addEventListener('dblclick', handlePaneDoubleClick)
$main.addEventListener('input', handlePaneInput)
$main.addEventListener('focusout', e => {
  flushPane(e.target.closest('[data-pane]'))
})
window.addEventListener('pagehide', flushAllPanes)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { flushAllPanes() }
})
localNotes.onChange(refreshPanes)

//EOF
