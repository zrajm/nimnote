// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Add a status icon (a rotating circular arrow) for indicating when server
// synchronization is occurring.
//
// This relies on the main program emitting the events 'sync:start' and
// 'sync:end' at the beginning and end of syncing.

import { $body, $doc, css, html } from './shared.js'

let observer
const [$spinner] = html(`<div class="sync-spinner" popover="manual">
  <svg fill="none" stroke="currentColor" stroke-width="2" width="24"
    height="24" viewBox="0 0 24 24"><path d="M23 4v6h-6M1 20v-6h6"/>
    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9
      9 0 0 0 20.49 15"/>
  </svg>
</div>`)

/** Functions ****************************************************************/

function showSpinner() {
  if ($spinner.matches(':popover-open')) { return }
  $spinner.showPopover()
  observer = new MutationObserver(raiseSpinner)
  for (const $dialog of document.querySelectorAll('dialog')) {
    observer.observe($dialog, { attributes: true, attributeFilter: ['open'] })
  }
}

// Close and reopen spinner, so that pops up over newly opened <dialog>.
function raiseSpinner(mutations) {
  if (mutations.every(({ target }) => !target.open)) { return }
  $spinner.hidePopover()
  $spinner.showPopover()
}

function hideSpinner() {
  observer?.disconnect()
  observer = null
  if (!$spinner.matches(':popover-open')) { return }
  $spinner.hidePopover()
}

/** Main *********************************************************************/

$doc.addEventListener('sync:start', showSpinner)
$doc.addEventListener('sync:end',   hideSpinner)

$body.append($spinner)

css(`
.sync-spinner {
  margin: 0; padding: 0; border: 0; background: none;
  position: fixed; inset: 12px auto auto 12px;
  pointer-events: none;
  overflow: hidden;
  color: inherit;
  & svg {
    animation: spin 2s linear infinite;
    transform-origin: center;
  }
}
@keyframes spin { to { transform: rotate(360deg) } }`)

//EOF
