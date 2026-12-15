// -*- mode: js; js-indent-level: 2; -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Add plus button in bottom right corner for creating a note.

import { $body, $pane, css, html, showError } from './shared.js'
import { showNote } from './note-pane.js'
import localNotes from './localnotes.js'

// Returns 12 char (URL-safe, unpadded) base64 string (with 72 bit randomness).
// Character set is [a-zA-Z0-9_-] (= 6 bits per character).
function randomNoteId() {
  const b64url = { '+': '-', '/': '_' }
  return btoa(String.fromCharCode(
    ...crypto.getRandomValues(new Uint8Array(9))
  )).replace(/[+\/]/g, c => b64url[c])
}

/* Floating Action Button */
const [$button] = html(
`<button class="fab" aria-label="Create new">
  <svg width="24" height="24" viewBox="0 0 8 8">
    <path stroke="currentColor" d="M4 0v8M0 4h8"/></svg></button>`)

css(`
.fab {
  touch-action: manipulation;
  position: fixed; right: 24px; bottom: 24px;
  width: 56px; height: 56px; border: none; border-radius: 50%;
  color: var(--on-accent); background: var(--accent);
  display: flex; & svg { margin: auto }
  box-shadow: 0 4px 12px #0008;
  &:hover {
    background: var(--accent-hover);
    box-shadow: 0 6px 16px #0008;
  }
  &:active { transform: scale(0.92) }
  &:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px }
}`)

$body.append($button)

$button.addEventListener('click', async () => {
  try {
    // Save the note currently being edited.
    const $textarea = $pane.querySelector('textarea')
    if ($textarea) {
      await localNotes.update({ id: $pane.dataset.id, text: $textarea.value })
    }
    // Create the new note, and open it in edit mode.
    const note = await localNotes.update({ id: randomNoteId(), text: '' })
    $pane.classList.remove('fancy')
    showNote(note)
    $button.blur()                             // don't leave focus on button
    requestAnimationFrame(() => {              // focus after layout/paint
      const $new = $pane.querySelector('textarea')
      $new?.focus()
      $new?.setSelectionRange(0, 0)            // caret at start
    })
  } catch (e) {
    showError(`Can't create note: ${e.message}`)
  }
})

//EOF
