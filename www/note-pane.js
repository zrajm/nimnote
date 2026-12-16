// -*- mode: js; js-indent-level: 2; -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

import { $doc, $pane } from './shared.js'
import htmlifyMarkdown from './htmlify-markdown.js'
import localNotes from './localnotes.js'

const MOUSE_DRAG_PX = 8                        // movement counted as a drag

export function showNote(note) {
  if (!note) { return }
  $pane.dataset.id = note.id
  if ($pane.dataset.pane === 'edit') {
    showSource(note.text)
  } else {
    $pane.replaceChildren(...htmlifyMarkdown(note.text))
  }
}

function showSource(text) {
  const $textarea = $doc.createElement('textarea')
  $textarea.value = text
  $pane.replaceChildren($textarea)
}

// On mousedown, 2nd click, store text cursor position (before word hiliting).
let caret, downX, downY
$pane.addEventListener('mousedown', e => {
  downX = e.clientX
  downY = e.clientY
  caret = e.detail === 2                       // on mousedown 2nd click
    ? e.target.selectionStart
    : null
})
$pane.addEventListener('dblclick', ({ target, clientX, clientY }) => {
  // Ignore double-click-drag (e.g. extending the word selection).
  if (Math.hypot(clientX - downX, clientY - downY) > MOUSE_DRAG_PX) { return }

  const $pane = target.closest('[data-pane]')
  const noteId = $pane.dataset.id
  const editMode = $pane.dataset.pane !== 'edit'
  $pane.dataset.pane = editMode ? 'edit' : 'view'

  // Switch to edit mode, displaing Markdown source.
  // (Loads the current note from localStorage and displays it.)
  // FIXME: Can we jump to the position the user clicked on here too?
  if (editMode) {
    localNotes.get(noteId).then(note => {
      showSource(note?.text ?? '')
    })
    return
  }

  // Switch to view mode, displaing rendered HTML.
  // (HTMLifies the current Markdown.)
  //
  // Insert backspace character at cursor position. (This survives Markdown
  // conversion, and we late insert an element to scroll to here.)
  const noteText = target.value
  localNotes.update({ id: noteId, text: noteText })
  $pane.replaceChildren(...htmlifyMarkdown(noteText, caret))

  // Jump to the position user clicked on in Markdown.
  if (caret != null) {
    const $anchor   = $pane.querySelector('[caret]')
    if (!$anchor) { return }
    const anchorBox = $anchor.getBoundingClientRect()
    $pane.scrollTo({
      top:  $pane.scrollTop  + anchorBox.top  - clientY,
      left: $pane.scrollLeft + anchorBox.left - clientX,
    })
  }
})

//EOF
