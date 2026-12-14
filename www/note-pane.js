// -*- mode: js; js-indent-level: 2; -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

import { $doc, $view } from './shared.js'
import htmlifyMarkdown from './htmlify-markdown.js'
import localNotes from './localnotes.js'

const MOUSE_DRAG_PX = 8                        // movement counted as a drag

export function showNote(note) {
  if (!note) { return }
  $view.dataset.id = note.id
  if ($view.classList.contains('fancy')) {
    htmlifyMarkdown($view, note.text)
  } else {
    showSource(note.text)
  }
}

function showSource(text) {
  const $textarea = $doc.createElement('textarea')
  $textarea.value = text
  $view.replaceChildren($textarea)
}

// On mousedown, 2nd click, store text cursor position (before word hiliting).
let caret, downX, downY
$view.addEventListener('mousedown', e => {
  downX = e.clientX
  downY = e.clientY
  caret = e.detail === 2                       // on mousedown 2nd click
    ? e.target.selectionStart
    : null
})
$view.addEventListener('dblclick', ({ target, clientX, clientY }) => {
  // Ignore double-click-drag (e.g. extending the word selection).
  if (Math.hypot(clientX - downX, clientY - downY) > MOUSE_DRAG_PX) { return }

  const noteId = $view.dataset.id
  // Go into 'fancy' mode, i.e. display rendered HTML.
  // (HTMLifies the current Markdown.)
  if ($view.classList.toggle('fancy')) {
    // Insert backspace character at cursor position. (This survives Markdown
    // conversion, and we late insert an element to scroll to here.)
    const scrollToMouse = caret != null        // non-nullish
    localNotes.update({
      id  : noteId,
      text: target.value,
    })
    const noteText = scrollToMouse
      ? (x => x.slice(0, caret) + '\b' + x.slice(caret))(target.value)
      : target.value
    htmlifyMarkdown($view, noteText)

    // Jump to the position user clicked on in Markdown.
    if (scrollToMouse) {
      const $anchor = $view.querySelector('[caret]')
      const anchorBox = $anchor.getBoundingClientRect()
      $view.scrollTo({
        top:  $view.scrollTop  + anchorBox.top  - clientY,
        left: $view.scrollLeft + anchorBox.left - clientX,
      })
    }
    return
  }

  // Go into non-'fancy' mode, i.e. display Markdown source.
  // (Loads the current note from localStorage and displays it.)
  // FIXME: Can we jump to the position the user clicked on here too?
  localNotes.get(noteId).then(note => {
    showSource(note?.text ?? '')
  })
})

//EOF
