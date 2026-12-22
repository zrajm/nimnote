// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

import './error-dialog.js'
import { html, $doc, $nav } from './shared.js'
import './resize-menu.js'
import './search.js'
import './sync-spinner.js'
import './new-note.js'
import { loadPane    } from './pane-base.js'
import { $activePane } from './pane-multi.js'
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
async function syncNote(id, remoteSynced) {
  const localNote = await localNotes.get(id)

  // Local missing: Pull.
  if (!localNote) { return pull(id) }

  // Remote missing: Push if new, delete if deleted remotely.
  if (remoteSynced == null) {
    if (!localNote.synced) { return push(localNote) }       // never synced
    if (!localNote.dirty ) { return localNotes.delete(id) } // unedited
    throw new SyncError("Conflict: Edited locally, deleted remotely",
                        { noteId: id })
  }

  // Remote unchanged (same `synced`): Push if local has changed.
  if (localNote.synced === remoteSynced) {
    if (!localNote.dirty) { return }           // local is unchanged
    return push(localNote)                     // edited locally only
  }

  // Remote changed: Pull, unless we also edited locally.
  if (!localNote.dirty) { return pull(id) }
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
async function pull(id) {
  const remoteNote = await remoteNotes.get(id)
  console.log(`pulled: ${id}`)
  if (remoteNote.deleted) { return localNotes.delete(id) }
  return localNotes.set(remoteNote)
}

// Push local note (minus `dirty`) & store reply (has new `synced`).
async function push({ dirty, ...note }) {
  const remoteNote = note.synced
    ? await remoteNotes.update(note)
    : await remoteNotes.create(note)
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
      localIds.delete(id)
      jobs.push(
        syncNote(id, synced)
          .then(note => fireEvent(note))
          .catch(fireEvent))
    }
    for (const id of localIds) {
      jobs.push(
        syncNote(id, null)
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
  if (!$activePane) { return }
  const noteId = event.target.closest('a[data-id]')?.dataset?.id
  loadPane($activePane, noteId)
}

// If no note is loaded, load first menu item into note pane.
function loadFirstMenuItem() {
  if ($activePane.dataset.id) { return }       // pane already has a note
  const $firstMenuItem = $nav.querySelector('[data-id]')
  const noteId = $firstMenuItem?.dataset.id
  loadPane($activePane, noteId)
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
populateNoteMenu().finally(loadFirstMenuItem)
syncAllNotes().finally(loadFirstMenuItem)

//EOF
