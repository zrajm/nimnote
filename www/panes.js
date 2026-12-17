// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

import { html, $pane } from './shared.js'
import htmlifyMarkdown from './htmlify-markdown.js'
import localNotes from './localnotes.js'

const MOUSE_DRAG_PX = 8                        // movement counted as a drag

let caret, downX, downY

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
  const [$tag] = html('<textarea class="edit">')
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
}

// Clear pane, creating new note. (Saves current note first.)
export async function clearPane($pane) {
  await savePane($pane)                        // save previous note
  const note = await localNotes.update({ id: randomNoteId() })
  $pane.dataset.pane = 'edit'                  // switch to edit mode
  return loadPane($pane, note.id)
}

// Toggle pane edit/view mode. If offset is given, then scroll that position in
// the text into view when transitioning edit -> view. (Other direction is not
// implemented.)
function togglePaneMode($pane, offset) {
  const editMode = $pane.dataset.pane !== 'edit'// change edit mode
  const noteText = $pane.querySelector('& > textarea')?.value
  const $view    = $pane.querySelector('& > .view')
  $pane.dataset.pane = editMode ? 'edit' : 'view'
  $view.replaceChildren(...(
    editMode
      ? []                                     // edit mode: save some RAM
      : htmlifyMarkdown(noteText, offset)      // view mode: update view
  ))
  return $view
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
  const $pane = target.closest('[data-pane]')
  const $view = togglePaneMode($pane, caret)

  // Jump to the position user clicked on in Markdown.
  if (caret != null) {
    const $anchor   = $view.querySelector('[caret]')
    if (!$anchor) { return }
    const anchorBox = $anchor.getBoundingClientRect()
    $pane.scrollTo({
      top:  $pane.scrollTop  + anchorBox.top  - clientY,
      left: $pane.scrollLeft + anchorBox.left - clientX,
    })
  }
}

/** Main *********************************************************************/

$pane.addEventListener('mousedown', handlePaneMousedown)
$pane.addEventListener('dblclick', handlePaneDoubleClick)

//EOF
