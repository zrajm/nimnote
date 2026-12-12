// -*- mode: js; js-indent-level: 2; -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

import { html, showError, $doc, $nav, $view } from './shared.js'
import './resize-menu.js'
import './search.js'
import './sync-icon.js'
import './new-note.js'
import { updateNotePane } from './note-pane.js'
import localNotes from './localnotes.js'

// Returns 12 char (URL-safe, unpadded) base64 string (with 72 bit randomness).
// Character set is [a-zA-z0-9_-] (= 6 bits per character).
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

class HTTPError extends Error {}
function handleErrors(e) {
  if (e instanceof HTTPError) {
    showError(`Server error: ${e.message}`)
  } else if (e instanceof SyntaxError) {
    showError('Server error: Invalid JSON response')
  } else {
    showError(`Network error: ${e.message}`)
  }
}

// Returns promise, resolving in JSON.
function fetchJSON(url) {
  return fetch(url).then(reply => reply.text().then(text => {
    if (text.startsWith('#!')) {
      throw new HTTPError('API call returned source code')
    }
    const body = JSON.parse(text)              // may throw SyntaxError
    // Server responded with a (JSON) error message.
    if (!reply.ok) {
      const err = new HTTPError(body?.message ?? `HTTP ${reply.status}`)
      err.status = reply.status
      err.code = body?.error
      err.body = body
      throw err
    }
    return body
  }))
}

// Fetch the heading from a Markdown document.
function getNoteHeading(noteText = '') {
  const [noteHeading] = (noteText.match(/^\s*(\S.*)/ ?? ['']))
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

// Make sure we have the latest version of each note, and populate the
// left-hand index menu with note data. FIXME: Sync is simplistic, we only
// check if server timestamp is the same as local timestamp, and if it isn't
// local note is overwritten by server note.)
async function syncNote(remoteNoteInfo) {
  const localNote = await localNotes.get(remoteNoteInfo.id)

  // Get note from cache (if exists and is newer or same as note on server).
  if (localNote && localNote.updated >= remoteNoteInfo.updated) { return }

  // Get note info from server.
  const remoteNote = await fetchJSON(`./api/notes?id=${remoteNoteInfo.id}`)
  await localNotes.set(remoteNote) // FIXME: Handle failure to write note
}

function titleStr(note) {
  return [
    `Note ID:\t${note.id ?? 'N/A'}`,
    `Updated:\t${dateStr(note.updated) ?? 'N/A'}`,
    `Created:\t${dateStr(note.created) ?? 'N/A'}`,
    `Synced:\t${dateStr(note.synced) ?? 'N/A'}`,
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
  $item.innerHTML = getNoteHeading(note.text)  // menu item text
  insertSorted($nav, $item)                    // insert (or move) in menu
}

// Synchronize all notes with server (in parallel).
async function syncAllNotes() {
  $doc.dispatchEvent(new Event('sync:start'))
  await fetchJSON('./api/notes').then(async noteList => {
    await Promise.all(noteList.list.map(syncNote))
    // FIXME: Push notes that only exist locally to server

    // When notes are loaded, load first item in note menu into note pane.
    const id = $nav.querySelector('[data-id]')?.dataset.id
    if (id) {                                    // at least one note in menu
      updateNotePane(await localNotes.get(id))   //   load into note pane
    }
  }).catch(handleErrors)  // catches only 1st error, but sync continues
  $doc.dispatchEvent(new Event('sync:end'))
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
    updateNotePane(note)
  })
}

/** Main *********************************************************************/

$nav.addEventListener('click', handleNoteMenuClick)
localNotes.onChange(note => updateNoteMenuItem(note))
syncAllNotes()

//EOF
