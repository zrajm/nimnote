// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Add a status icon (a rotating circular arrow) for indicating when server
// synchronization is occurring.
//
// This relies on the main program emitting the events 'sync:start' and
// 'sync:end' at the beginning and end of syncing.

import { $body, css, html } from './shared.js'

/** Main *********************************************************************/

$body.append(...html(`<div class="sync">
  <svg fill="none" stroke="currentColor" stroke-width="2" width="24"
    height="24" viewBox="0 0 24 24"><path d="M23 4v6h-6M1 20v-6h6"/>
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9
        9 0 0 0 20.49 15"/>
  </svg>
</div>`))

css(`
body.syncing .sync { display: block }
.sync {
  display: none;
  position: absolute; inset: 12px 12px auto auto;
  pointer-events: none;
  & svg {
    animation: spin 2s linear infinite;
    transform-origin: center;
    opacity: .8;
  }
}
@keyframes spin {
  to { transform: rotate(360deg); }
}`)

//EOF
