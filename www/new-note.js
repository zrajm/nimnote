// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Add plus button in bottom right corner for creating a note.

import { $body, $pane, css, html } from './shared.js'
import { clearPane   } from './pane-base.js'
import { $activePane } from './pane-multi.js'

const [$button] = html(                        // floating action button
`<button class="fab" aria-label="Create new">
  <svg width="24" height="24" viewBox="0 0 8 8">
    <path stroke="currentColor" d="M4 0v8M0 4h8"/></svg></button>`)

/** Functions ****************************************************************/

async function handleButtonClick() {
  if (!$activePane) { return }
  try {
    await clearPane($activePane)
    $activePane.querySelector('& > textarea')?.focus()
  } catch (cause) {
    throw Error("Can't create note", { cause })
  }
}

/** Main *********************************************************************/

$body.append($button)
$button.addEventListener('click', handleButtonClick)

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

//EOF
