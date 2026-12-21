// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Error handler. This handles 'sync:error' events, as well as thrown errors.
// (The benefit of 'sync:error' is that individual notes may report errors, but
// the sync will proceed for all other non-faulty notes.) Catches all errors
// throws by subsequently imported modules. (So import this first!)
//
// Errors are displayed in a simple dialog, which pops up on the first error to
// arrive. If additional errors appear while the dialog is open, these are
// simply added to the dialog. When dialog is dismissed by the user the
// reported errors are forgotten. The dialog will reappear again if additional
// errors occur.
//
// Errors are also dumped onto the console (with a complete stack trace).

import { $body, $doc, $nav, $win, css, html } from './shared.js'

const [$dialog] = html(`
<dialog title="Esc to close.">
  <div>
    <h2>Error</h2>
    <ul class="messages"></ul>
    <form method="dialog"><button>×</button></form>
  </div>
</dialog>`)
const $messages = $dialog.querySelector('.messages')

/** Functions ****************************************************************/

function showError(errMsg) {
  const [$div] = html('<li>')
  $div.textContent = errMsg
  $messages.append($div)
  if ($dialog.open) { return }
  $dialog.showModal()
}

function handleErrors(err) {
  try {
    let message = err?.message ?? String(err)
    const cause = err?.cause
    if (err?.noteId ?? cause?.noteId) {
      message += ` (when syncing note with ID '${err?.noteId ?? cause?.noteId}')`
    }
    if (cause) {
      const from = cause?.url ? ` from ${new URL(cause.url, location)}` : ''
      message += cause?.name === 'SyncError'
        ? `\n(Received '${cause.message}'${from})`
        : `\n(Got error '${cause.message}')`
    }
    showError(message)
  } catch (e) { console.error(e) }             // console only, don't recurse
  console.error(err)                           // also dump to console
}

// Display a status icon on the note menu.
function noteMessage(errorOrNote) {
  const isError = errorOrNote instanceof Error
  const [id, msg] = [errorOrNote[isError ? 'noteId' : 'id'], errorOrNote]
  let $link = $nav.querySelector(`[data-id="${id}"]`)
  if (!$link) { return }
  $link.classList.add(isError ? 'bad' : 'good')
  if (isError) {
      $link.title += `\n\nERROR:\n${String(msg)}`
  }
}

// Close dialog if user clicks outside it. (Clicking anywhere on the screen,
// except on a child element of the dialog, means target is set to the dialog
// element.)
function handleDialogClick({ target }) {
  if (target !== $dialog) { return }           // true for all of screen,
  $dialog.close()                              //   except <dialog> children
}

// On dialog close (of any type) clear error messages.
function handleDialogClose() {
  $messages.replaceChildren()
}

/** Main *********************************************************************/

$doc.addEventListener('sync:error',         e => noteMessage(e.detail))
$doc.addEventListener('sync:note',          e => noteMessage(e.detail))
$win.addEventListener('error',              e => handleErrors(e.error ?? e.message))
$win.addEventListener('unhandledrejection', e => handleErrors(e.reason))
$dialog.addEventListener('click', handleDialogClick)  // close dialog on click
$dialog.addEventListener('close', handleDialogClose)  // clear error msgs

$body.prepend($dialog)

// Clicking <dialog> padding will close the dialog.
// To avoid confusion, padding is therefore zero.
css(`
dialog, dialog > div { border-radius: 12px }
dialog {
  padding: 0; border: 0; background: none;
  box-shadow: 0 10px 30px #0004;
  &::backdrop {
    backdrop-filter: blur(10px) saturate(20%);
    background: #0003;
  }
  h2 { margin: 0 }
  ul.messages {
    padding-left: 16px;
    li { margin: 5px 0; }
  }
  button {
    &:hover { background: #fff3; border-radius: 4px }
    border: 0; background: none;
    font-size: 22px; line-height: .1; opacity: .5;
    outline: 0;
    position: absolute; top: 6px; right: 6px;
    width: 26px; height: 26px;
  }
  & > div {
    border: 1px solid #fff6;
    padding: .5rem 1rem;
    background: #fff1; backdrop-filter: blur(9999px);
    max-width: 50ch;
  }
}
/* CSS for note menu items */
nav a[data-id] {
  position: relative;
  &:after {
    position: absolute;
    font-size: 160%;
    inset: 0 8px 0 auto; margin: auto;
    width: fit-content; height: fit-content;
  }
  &.good:after { content: "👍"; filter: saturate(0); opacity: .2 }
  &.bad:after  { content: "⚠️"; filter: saturate(.75)
      drop-shadow(0 0 1px var(--menu-bg))
      drop-shadow(0 0 1px var(--menu-bg))
      drop-shadow(0 0 1px var(--menu-bg))
      drop-shadow(0 0 2px var(--menu-bg))
      drop-shadow(0 0 2px var(--menu-bg))
      drop-shadow(0 0 3px var(--menu-bg));
  }
}`)

//EOF
