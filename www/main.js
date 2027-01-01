// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026-2027 by zrajm. License: GPLv2.

import './error-dialog.js'
import {
  appUrl, getLinkNoteId, hasQualifierKey, isMobile, renderMarkdown, $doc, $main,
} from './shared.js'
import './menu.js'
import './search.js'
import './sync-spinner.js'
import './new-note.js'
import { getNoteId, getSubpane, loadPane } from './pane-base.js'
import localNotes from './localnotes.js'
import remoteNotes, { SyncError } from './remotenotes.js'

if (!isMobile) { await import('./pane-multi.js') } // optional

/** Functions ****************************************************************/

// Focus the active pane if the focused element disappears or is hidden.
function keepFocusVisible() {
  let $last = document.activeElement
  $doc.addEventListener('focusin', e => { $last = e.target })
  new MutationObserver(() => {
    if (!$last || $last.checkVisibility({ visibilityProperty: true })) { return }
    const lost = [$last, document.body].includes($doc.activeElement)
    $last = null
    if (!lost) { return }
    const $pane = getActivePane()
    if ($pane) { getSubpane($pane)?.focus({ preventScroll: true }) }
  }).observe(document.body, { subtree: true, childList: true, attributes: true })
}

// Synchronize an individual note with server.
// (If note doesn't exist on server, then remoteSynced = null).
// (If exists locally then existsLocally = true, otherwise false.)
async function syncNote(id, existsLocally, remoteSynced) {
  const localNote = existsLocally ? await localNotes.get(id) : null

  // Local missing: Pull.
  if (!localNote) { return pull(id, remoteSynced) }

  // Remote missing: Push if new, delete if deleted remotely.
  if (remoteSynced == null) {
    if (!localNote.synced) { return push(localNote) }       // never synced
    if (!localNote.dirty ) { return localNotes.delete(id) } // unedited
    throw new SyncError("Conflict: Edited locally, deleted remotely",
                        { noteId: id })
  }

  // Remote unchanged (same `synced`): Push if local has changed.
  if (localNote.synced === remoteSynced) {
    if (!localNote.dirty) { return localNote } // local is unchanged
    return push(localNote)                     // edited locally only
  }

  // Remote changed: Pull, unless we also edited locally.
  if (!localNote.dirty) { return pull(id, remoteSynced) }
  throw new SyncError("Conflict: Edited both locally and remotely" +
                      `\nLocal:\t\t${localNote.synced} (dirty)` +
                      `\nRemote:\t${remoteSynced}`,
                      { noteId: id })
}

// Fetch the remote note and store it locally,
// or delete locally if tombstone was fetched.
async function pull(id, remoteSynced) {
  const remoteNote = await remoteNotes.pull(id)
  console.log(`pulled: ${id}`)
  if (remoteSynced !== remoteNote.synced) {
    console.warn(`Listing of note '${id}' says 'synced' = '${remoteSynced}' ` +
                 `but note itself says '${remoteNote.synced}'`)
  }
  if (remoteNote.deleted) { return localNotes.delete(id) }
  return localNotes.set(remoteNote)
}

// Push local note (minus `dirty`) & store reply (has new `synced`).
async function push({ dirty, ...note }) {
  const remoteNote = await remoteNotes.push(note)
  console.log(`pushed: ${note.id}`)
  return localNotes.set(remoteNote, note.updated)
}

// Synchronize all notes with server (in parallel).
function syncAllNotes() {
  function fireEvent(detail) {
    const name = detail instanceof Error ? 'error' :
          typeof detail === 'object'     ? 'note'  : detail
    $doc.dispatchEvent(new CustomEvent(`sync:${name}`, { detail }))
  }
  if (!navigator.onLine) { return Promise.resolve() } // 'online' retries
  fireEvent('start')
  return Promise.all([
    remoteNotes.list().then(x => x.list),      // contains `{ id, synced }`
    localNotes.list(),                         // contains `id`
  ]).then(([remoteInfo, localIds]) => {
    const jobs = []
    for (const { id, synced } of remoteInfo) {
      jobs.push(
        syncNote(id, localIds.delete(id), synced)
          .then(note => fireEvent(note))
          .catch(fireEvent))
    }
    for (const id of localIds) {
      jobs.push(
        syncNote(id, true, null)
          .then(note => fireEvent(note))
          .catch(fireEvent))
    }
    return Promise.all(jobs)                   // wait for every note
  }).catch(fireEvent)                          // list() failures -> sync:error
    .finally(() => fireEvent('end'))
}

// Load the note from '?id=' (if any) into the pane.
async function loadStartNote() {
  if (!startId || getNoteId()) { return }
  await loadPane(startId)
  if (getNoteId()) { scrollToHash(getActivePane()) }
}

function getActivePane() {
  return $main.querySelector('[data-pane].active')
    ?? $main.querySelector('[data-pane]')
}

// Return hash fragment of URL (may be a bare '#'), or undefined if none.
function getHash() {
  return location.href.match(/#.*/)?.[0]
}

// Scroll pane (in view mode) to its hash target, or to the top if no target.
function scrollToHash($pane) {
  if ($pane.dataset.pane !== 'view') { return }
  const id = decodeURIComponent($pane.dataset.hash?.slice(1) ?? '')
  const $target = id && $pane.querySelector(`.view [id="${CSS.escape(id)}"]`)
  if ($target) {
    $target.scrollIntoView()
  } else {
    $pane.scrollTop = 0
  }
}

// What a pane is showing. (A hash means view mode, no hash means edit mode.)
function stateOf($pane) {
  const { id, pane, hash } = $pane.dataset
  return { id, hash: pane === 'view' ? hash || '#' : undefined }
}

// Reflect the active pane's note and hash in the URL (without reloading).
function updateUrl() {
  const $pane = getActivePane()
  const url = new URL(location)
  const id = $pane?.dataset.id
  if (id) {
    url.searchParams.set('id', id)
  } else {
    url.searchParams.delete('id')
  }
  if ($pane) { shown.set($pane, stateOf($pane)) }
  url.hash = $pane?.dataset.pane === 'view'    // view mode: at least '#'
    ? $pane.dataset.hash || '#' : ''
  history.replaceState(history.state, '', url)
}

// Record mode and note changes, including those made outside navigation.
function handlePaneChange(mutations) {
  for (const { target: $pane, attributeName, oldValue } of mutations) {
    if ((attributeName === 'data-pane' && $pane.dataset.pane === 'edit') ||
        (attributeName === 'data-id' && oldValue != null)) {
      delete $pane.dataset.hash
    }
  }
  for (const $pane of new Set(mutations.map(x => x.target))) {
    const previous = shown.get($pane)
    const current = stateOf($pane)
    if (previous?.id && !restoring.has($pane) &&
        (previous.id !== current.id || previous.hash !== current.hash)) {
      const trail = getTrail($pane)
      trail.back.push(previous)
      trail.fwd = []
    }
    shown.set($pane, current)
  }
  updateUrl()
}

function goToHash($pane, hash) {
  if (hash) {
    $pane.dataset.hash = hash
  } else {
    delete $pane.dataset.hash
  }
  updateUrl()
  scrollToHash($pane)
}

// Return the pane's own little history.
function getTrail($pane) {
  if (!trails.has($pane)) { trails.set($pane, { back: [], fwd: [] }) }
  return trails.get($pane)
}

// Make pane show the given note, mode and hash.
async function show($pane, { id, hash }) {
  if (id !== $pane.dataset.id) {
    await loadPane(id)                         // loads into active pane
    if ($pane.dataset.id !== id) { throw Error(`Note '${id}' not found`) }
  }
  const mode = hash ? 'view' : 'edit'
  if ($pane.dataset.pane !== mode) {
    if (mode === 'view') {
      renderMarkdown($pane.querySelector('.view'),
                     $pane.querySelector('.edit').value)
    } else {
      $pane.querySelector('.view').replaceChildren()
    }
    $pane.dataset.pane = mode
    getSubpane($pane).focus({ preventScroll: true })
  }
  goToHash($pane, hash)
}

// Show target in pane, without recording it in the pane's history.
async function restore($pane, target) {
  restoring.add($pane)
  try {
    await show($pane, target)
  } finally {
    // Allow any pending MutationObserver notification to run while suppressed.
    await Promise.resolve()
    restoring.delete($pane)
  }
}

// Go somewhere new, recording exactly one history event.
async function visit($pane, target) {
  const now = stateOf($pane)
  if (target.id === now.id && target.hash === now.hash) { return }
  const trail = getTrail($pane)
  trail.back.push(now)
  trail.fwd = []
  await restore($pane, target)
}

// Move back (-1) or forward (+1) in the active pane's history.
async function step(direction) {
  const $pane = getActivePane()
  const { back, fwd } = getTrail($pane)
  const [from, to] = direction < 0 ? [back, fwd] : [fwd, back]
  if (!from.length) {
    if (direction < 0) {
      throw Error("To REALLY exit Nimnote, you'll have " +
                  "to use the history menu. Sorry! :(")
    }
    return
  }
  const target = from.pop()
  const now = stateOf($pane)
  to.push(now)
  await restore($pane, target)
}

// Surround the current browser history entry with a 'back' and a 'fwd' entry,
// so that the back/forward buttons can be caught. (Needs a user gesture.)
function trapHistory() {
  if (history.state === 'mid') { return }
  history.replaceState('back', '')
  history.pushState('mid', '')
  history.pushState('fwd', '')
  history.back()
}

// Open links to notes in the current pane.
function handleLinkClick(event) {
  const $link = event.target.closest('.view a[href]')
  if (!$link || hasQualifierKey(event)) { return }
  const $pane = $link.closest('[data-pane]')
  const href = $link.getAttribute('href')
  const url = appUrl(href)
  const id = href.startsWith('#') ? $pane.dataset.id : getLinkNoteId(url)
  if (!id) { return }
  event.preventDefault()
  $link.closest('.view').focus({ preventScroll: true }) // activates pane
  trapHistory()
  return visit($pane, { id, hash: href.match(/#.*/) ? url.hash || '#' : undefined })
}

function handlePopstate({ state }) {
  if (state === 'back') {
    step(-1)
    history.forward()                          // return to middle entry
  } else if (state === 'fwd') {
    step(1)
    history.back()                             // return to middle entry
  } else if (state === 'mid') {
    updateUrl()
  } else {                                     // hash typed in address bar
    const $pane = getActivePane()
    visit($pane, { id: $pane.dataset.id, hash: getHash() })
  }
}

/** Main *********************************************************************/

const startId = getLinkNoteId(location)
const trails = new WeakMap()                   // per pane history
const shown = new WeakMap()                    // what each pane last showed
const restoring = new WeakSet()                // panes moving in history
const startHash = getHash()
if (startHash) {                               // hash in URL: view mode
  Object.assign(getActivePane().dataset, { pane: 'view', hash: startHash })
}
shown.set(getActivePane(), stateOf(getActivePane()))
new MutationObserver(handlePaneChange).observe($main, {
  subtree: true, attributeOldValue: true,
  attributeFilter: ['class', 'data-id', 'data-pane'],
})
window.addEventListener('popstate', handlePopstate)
$main.addEventListener('click', handleLinkClick)
$main.addEventListener('dblclick', e => {
  if (e.target.closest?.('[data-pane]')) { trapHistory() }
}, true)
window.addEventListener('click', e => {        // 'new note' button
  if (e.target.closest?.('.fab, nav a[href]')) { trapHistory() }
}, true)

Promise.allSettled([loadStartNote(), syncAllNotes()])
  .then(loadStartNote)
window.addEventListener('online', syncAllNotes)

keepFocusVisible()

// Offline support, and ask browser to never purge IndexedDB.
if (isSecureContext) {
  navigator.serviceWorker.register('offline.js')
  navigator.serviceWorker.ready.then(({ active }) => active.postMessage([
    './', 'manifest.json', 'www/nimnote.svg',
    ...performance.getEntriesByType('resource').map(x => x.name),
  ]))
  navigator.storage.persist()
} else {
  throw Error('Offline mode only works with HTTPS (or localhost)')
}

//EOF
