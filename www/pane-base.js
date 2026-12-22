// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Functions for handling an individual note pane. A pane is either in 'edit'
// or 'view' mode (in which the user either edits, or views the rendered
// markdown). Only one view is shown at a time. The subpanes are focusable, but
// the outer pane element is not.
//
// This module only knows about one pane at a time: the selected one (see
// selectPane()). All exported functions act on that pane.
//
// In the DOM a pane consists of a '[data-pane]' wrapping element, and subpane
// element for each mode ('.edit' and '.view').
//
//  <article data-pane="edit" tabindex="-1" data-id="...">
//    <textarea class="edit" placeholder="(empty)">...</textarea>
//    <div class="view" tabindex="0">...</div>
//  </article>

import { html, $main } from './shared.js'
import htmlifyMarkdown from './htmlify-markdown.js'
import localNotes from './localnotes.js'

const MOUSE_DRAG_PX = 8                        // movement counted as a drag
const AUTOSAVE_MS = 1000                       // typing pause before saving

let caret, downX, downY
let $selected = null                           // pane acted upon
let $unsaved = null                            // pane with pending autosave
let saveTimer

/** Functions ****************************************************************/

// Returns the pane that element $el is in (or null).
function paneOf($el) {
  return $el?.closest?.('[data-pane]') ?? null
}

// Returns a new, empty pane element (not inserted into the DOM).
export function createPane(mode) {
  mode = mode === 'view' ? 'view' : 'edit'     // may come from drag data
  return html(`<article data-pane="${mode}" tabindex="-1">`)[0]
}

// Returns mode of pane ('edit' or 'view').
export function getPaneMode() {
  return $selected.dataset.pane
}

// Select the pane to act upon.
export function selectPane($pane) {
  $selected = $pane
}

// Returns ID of note in pane (or undefined).
export function getNoteId() {
  return $selected.dataset.id
}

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

// Save note in given pane as local note.
async function save($pane) {
  if ($pane === $unsaved) {                    // cancel pending autosave
    clearTimeout(saveTimer)
    $unsaved = null
  }
  const $textarea = $pane.querySelector('& > textarea')
  if (!$textarea) { return }
  return localNotes.update({
    id  : $pane.dataset.id,
    text: $textarea.value,
  })
}

// Load local note into given pane. (Saves current note first.)
async function load($pane, noteId) {
  if (noteId == null || noteId === $pane.dataset.id) { return }
  await save($pane)                            // save previous note
  const note = await localNotes.get(noteId)
  if (!note) { return }
  $pane.replaceChildren(editSubpane(note.text), viewSubpane(note.text))
  $pane.dataset.id = note.id
  const $subpane = $pane.querySelector(`.${$pane.dataset.pane}`)
  $subpane?.focus()
  if ($subpane.matches('textarea')) { $subpane.setSelectionRange(0, 0) }
  $subpane.scrollTop = 0
}

// The exported functions read $selected once, before any 'await', so a change
// of selection does not affect an operation already started.
export function savePane() {
  return save($selected)
}

export function loadPane(noteId) {
  return load($selected, noteId)
}

// Clear pane, creating new note. (Saves current note first.)
export async function clearPane() {
  const $pane = $selected
  await save($pane)                            // save previous note
  const note = await localNotes.update({ id: randomNoteId() })
  $pane.dataset.pane = 'edit'                  // switch to edit mode
  return load($pane, note.id)
}

// Update pane if it shows the given (saved or synced) note.
export function refreshPane(note) {
  const $pane = $selected
  if (note.deleted) { return }
  if ($pane.dataset.id !== note.id || $pane === $unsaved) { return }
  const $textarea = $pane.querySelector('& > textarea')
  if (!$textarea || $textarea.value === note.text) { return }
  $textarea.value = note.text
  if ($pane.dataset.pane === 'view') {
    $pane.querySelector('& > .view')
      .replaceChildren(...htmlifyMarkdown(note.text))
  }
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
  const $pane = paneOf(target)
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

// (Re)start autosave timer on every edit.
function handlePaneInput({ target }) {
  const $pane = paneOf(target)
  if (!$pane) { return }
  if ($pane !== $unsaved) { flush() }          // don't drop earlier edits
  clearTimeout(saveTimer)
  $unsaved = $pane
  saveTimer = setTimeout(flush, AUTOSAVE_MS)
}

// Save now, if there is a pending autosave.
function flush() {
  if ($unsaved) { save($unsaved) }
}

/** Main *********************************************************************/

// Use existing pane, or create one.
$selected = $main.querySelector('[data-pane]')
if (!$selected) {
  $selected = createPane()
  $main.append($selected)
}

$main.addEventListener('mousedown', handlePaneMousedown)
$main.addEventListener('dblclick', handlePaneDoubleClick)
$main.addEventListener('input', handlePaneInput)
$main.addEventListener('focusout', flush)
window.addEventListener('pagehide', flush)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { flush() }
})
localNotes.onChange(refreshPane)

//EOF
