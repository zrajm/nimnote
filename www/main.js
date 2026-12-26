// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

import './error-dialog.js'
import { appUrl, html, renderMarkdown, $doc, $main, $nav } from './shared.js'
import './resize-menu.js'
import './search.js'
import './sync-spinner.js'
import './new-note.js'
import { getNoteId, loadPane } from './pane-base.js'
import './pane-multi.js'                       // optional
import localNotes from './localnotes.js'
import remoteNotes, { SyncError } from './remotenotes.js'

// Regex matching heading + 1st paragraph of note (skipping metadata preamble).
const HEADING_REGEX = RegExp(
  '^_(?:C|H)?(_P)(\n_P)?(?:\n|$)'.replace(/[_PCH]/g, x => ({
    C: /(?:<!--[^]*?-->)+/,                    // HTML comments
    H: /(?:[a-z0-9.-]+:.*(?:\n[ \t].*)*\n)+\n/,// HTTP header-like
    P: /(?:.*(?:\n|$))+?/,                     // paragraph
    _: /\s*(?=\S)/,                            // pre-paragraph space
  }[x].source)), 'i')

/** Functions ****************************************************************/

function dateStr(epochMs) {
  if (epochMs == null) { return null }
  const x = new Intl.DateTimeFormat('en-US', {
    hour12: false, timeZoneName: 'longOffset',
    year: 'numeric',  month: '2-digit',    day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(epochMs))
    .reduce((a, { type, value }) => (a[type] = value, a), {})

  // timeZoneName is 'GMT+02:00' or 'GMT' for UTC.
  return `${x.year}-${x.month}-${x.day} `
    + `${x.hour}:${x.minute}:${x.second} `
    + x.timeZoneName.replace(/^GMT(.*)$/, (_, x) => x || '+00:00')
}

// Return heading + first line of content from Markdown text.
function getNoteHeading(text = '') {
  const [_, firstLine = '', secondLine = ''] = text.match(HEADING_REGEX) ?? []
  return [firstLine, secondLine]
    .map(x => x.trim().replace(/^#+ */, '').replace(/\s+/, ' '))
}

function insertSorted($parent, $elem) {
  const sortby   = Number($elem.dataset.sortby)
  const id       = $elem.dataset.id
  const children = $parent.children
  let lo = 0
  let hi = children.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const $child      = children[mid]
    const childSortby = Number($child.dataset.sortby)
    const childId     = $child.dataset.id
    if (sortby > childSortby || (sortby === childSortby && id < childId)) {
      hi = mid
    } else {
      lo = mid + 1
    }
  }
  // Insert (or move) element into place.
  $parent.insertBefore($elem, children[lo] ?? null)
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

function titleStr(note) {
  return [
    `Note ID:\t${note.id ?? 'N/A'}`,
    `Updated:\t${dateStr(note.updated) ?? 'N/A'}`,
    `Created:\t${dateStr(note.created) ?? 'N/A'}`,
    `Synced:\t${dateStr(note.synced)   ?? 'N/A'}`,
  ].join('\n')
}

// Add an individual menu item (inserting it in the correct place).
function updateNoteMenuItem(note) {
  let $item = $nav.querySelector(`[data-id="${note.id}"]`)
  if (note.deleted) {                          // note tombstone
    $item?.remove()                            //   remove from menu (if there)
    return
  }
  // Create (or update) menu item data.
  $item ??= html(`<a data-id="${note.id}">`)[0]
  $item.dataset.sortby = note.updated          // sort-by = updated time
  $item.title = titleStr(note)                 // mouseover text
  const [$head, $br, $text] = html('<strong></strong><br><small></small>')
  const [head, text] = getNoteHeading(note.text)
  $head.textContent = head
  $text.textContent = text
  $item.replaceChildren($head, $br, $text)
  insertSorted($nav, $item)                    // insert (or move) in menu
}

// Populate note menu with all the local notes.
async function populateNoteMenu() {
  try {
    await Promise.allSettled(Array.from(
      await localNotes.list(),
      id => localNotes.get(id).then(updateNoteMenuItem),
    ))
  } catch (cause) {
    throw Error("Client error: Can't show menu", { cause })
  }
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

// Load a note into the active pane.
function handleNoteMenuClick(event) {
  const { button: nonLeft, metaKey, ctrlKey, shiftKey, altKey } = event
  if (nonLeft || metaKey || ctrlKey || shiftKey || altKey) { return }
  event.preventDefault()
  const noteId = event.target.closest('a[data-id]')?.dataset?.id
  if (noteId) { trapHistory() }
  loadPane(noteId)
}

// If no note is loaded, load the note from '?id=' into note pane. If 'fallback'
// is true and that note isn't found, load first menu item instead.
function loadFirstMenuItem(fallback) {
  if (getNoteId()) { return }                  // pane already has a note
  const $item =
    (startId && $nav.querySelector(`[data-id="${CSS.escape(startId)}"]`))
    || (fallback && $nav.querySelector('[data-id]'))
  if ($item) {
    loadPane($item.dataset.id).then(() => scrollToHash(getActivePane()))
  }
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
    $pane.querySelector(`.${mode}`).focus({ preventScroll: true })
  }
  goToHash($pane, hash)
}

// Go somewhere new, recording exactly one history event.
async function visit($pane, target) {
  const now = stateOf($pane)
  if (target.id === now.id && target.hash === now.hash) { return }
  const trail = getTrail($pane)
  trail.back.push(now)
  trail.fwd = []
  restoring.add($pane)
  try {
    await show($pane, target)
  } finally {
    // Allow any pending MutationObserver notification to run while suppressed.
    await Promise.resolve()
    restoring.delete($pane)
  }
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
  restoring.add($pane)
  try {
    await show($pane, target)
  } finally {
    await Promise.resolve()
    restoring.delete($pane)
  }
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
  const { metaKey, ctrlKey, shiftKey, altKey } = event
  const $link = event.target.closest('.view a[href]')
  if (!$link || metaKey || ctrlKey || shiftKey || altKey) { return }
  const $pane = $link.closest('[data-pane]')
  const href = $link.getAttribute('href')
  const url = appUrl(href)
  const id = href.startsWith('#') ? $pane.dataset.id : url?.searchParams.get('id')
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

// Add vertical scroll fade to note menu.
// (This disables the scroll fade when reaching start/end of menu.)
function trackScroll($el) {
  function update() {
    $el.classList.toggle('top', $el.scrollTop <= 0)
    $el.classList.toggle(
      'bottom', $el.scrollTop + $el.clientHeight >= $el.scrollHeight - 1)
  }
  const ro = new ResizeObserver(update)
  function observeChildren() {
    ro.disconnect()
    ro.observe($el)
    for (const child of $el.children) { ro.observe(child) }
    update()
  }
  $el.addEventListener('scroll', update, { passive: true })
  new MutationObserver(observeChildren).observe($el, { childList: true })
  observeChildren()
}

/** Main *********************************************************************/

$nav.addEventListener('click', handleNoteMenuClick)
trackScroll($nav)

localNotes.onChange(note => updateNoteMenuItem(note))

const startId = new URLSearchParams(location.search).get('id')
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
  if (e.target.closest?.('.fab')) { trapHistory() }
}, true)

const menuReady = populateNoteMenu()
  .finally(() => loadFirstMenuItem(!startId))
Promise.allSettled([menuReady, syncAllNotes()])
  .then(() => loadFirstMenuItem(true))

//EOF
