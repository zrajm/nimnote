// -*- mode: js; js-indent-level: 2; -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

import { html, showError, $body, $doc, $nav, $view } from './shared.js'
import './resize-menu.js'
import './search.js'
import './sync-icon.js'
import './new-note.js'
import { showNote } from './note-pane.js'
import localNotes from './localnotes.js'
import remoteNotes, { SyncError } from './remotenotes.js'

// Returns 12 char (URL-safe, unpadded) base64 string (with 72 bit randomness).
// Character set is [a-zA-Z0-9_-] (= 6 bits per character).
function randomNoteId() {
  const b64url = { '+': '-', '/': '_' }
  return btoa(String.fromCharCode(
    ...crypto.getRandomValues(new Uint8Array(9))
  )).replace(/[+\/]/g, c => b64url[c])
}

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

function handleErrors(err) {
  let message = err.message
  const cause = err?.cause
  if (err?.noteId ?? cause?.noteId) {
    message += ` (when syncing note with ID '${err?.noteId ?? cause?.noteId}')`
  }
  if (cause) {
    const from = cause?.url ? ` from ${new URL(cause.url, location)}` : ''
    message += cause instanceof SyncError
      ? `\n(Received '${cause.message}'${from})`
      : `\n(Got error '${cause.message}')`
  }
  showError(message)
  console.error(err)                           // also dump to console
}

// Fetch the heading from a Markdown document.
function getNoteHeading(noteText = '') {
  const [noteHeading] = noteText.match(/^\s*(\S.*)/) ?? ['']
  return noteHeading.trim().replace(/^#+ */, '')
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
  throw new SyncError("Conflict: Edited both locally and remotely",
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
  $item.textContent = getNoteHeading(note.text)// menu item text
  insertSorted($nav, $item)                    // insert (or move) in menu
}

// Populate note menu with all the local notes.
async function populateNoteMenu() {
  try {
    await Promise.allSettled(Array.from(
      await localNotes.list(),
      id => localNotes.get(id).then(updateNoteMenuItem),
    ))
  } catch (e) {
    showError(`Client error: Can't show menu: ${e}`)
  }
}

// Fetch the remote note and store it locally,
// or delete locally if tombstone was fetched.
async function pull(id) {
  const remoteNote = await remoteNotes.get(id)
  if (remoteNote.deleted) { return localNotes.delete(id) }
  return localNotes.set(remoteNote)
}

// Push local note (minus `dirty`) & store reply (has new `synced`).
async function push({ dirty, ...note }) {
  const remoteNote = note.synced
    ? await remoteNotes.update(note)
    : await remoteNotes.create(note)
  return localNotes.set(remoteNote, note.updated)
}

// Synchronize all notes with server (in parallel).
function syncAllNotes() {
  function fireEvent(detail) {
    const name = detail instanceof Error ? 'error' : detail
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
      jobs.push(syncNote(id, synced).catch(fireEvent))
    }
    for (const id of localIds) {
      jobs.push(syncNote(id, null).catch(fireEvent))
    }
    return Promise.all(jobs)                   // wait for every note
  }).catch(fireEvent)                          // list() failures -> sync:error
    .finally(() => fireEvent('end'))
}

function handleNoteMenuClick(event) {
  const $a = event.target.closest('a[data-id]')
  const { button: nonLeft, metaKey, ctrlKey, shiftKey, altKey } = event
  if (!$a || nonLeft || metaKey || ctrlKey || shiftKey || altKey) { return }
  event.preventDefault()

  // In edit mode, save current note locally.
  const $textarea = $view.querySelector('textarea')
  if ($textarea) {
    localNotes.update({
      id  : $view.dataset.id,
      text: $textarea.value,
    })
  }
  // Load selected note into editing pane.
  const noteId = $a.dataset.id
  localNotes.get(noteId).then(note => {
    showNote(note)
  })
}

// If no note is loaded, load first menu item into note pane.
async function showFirstNote() {
  if ($view.dataset.id) { return }             // pane already has a note
  const id = $nav.querySelector('[data-id]')?.dataset.id
  if (!id) { return }                          // no notes in menu
  showNote(await localNotes.get(id))           // load into note pane
}

/** Main *********************************************************************/

$nav.addEventListener('click', handleNoteMenuClick)
$doc.addEventListener('sync:start', () => $body.classList.add('syncing'))
$doc.addEventListener('sync:end',   () => $body.classList.remove('syncing'))
$doc.addEventListener('sync:error', e  => handleErrors(e.detail))

localNotes.onChange(note => updateNoteMenuItem(note))
populateNoteMenu().finally(showFirstNote)
syncAllNotes().finally(showFirstNote)

//EOF
