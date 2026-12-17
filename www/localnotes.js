// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Class for handling storing of notes locally. Uses IndexedDB.
//
// A note is an object with the structure:
//
// {
//   id: ...,            // 12 char URL-safe base64 random string
//   text: ...,          // note Markdown text
//   created: ...,       // created time, milliseconds since epoch
//   updated: ...,       // last updated, milliseconds since epoch
// }
//
// For set() and update() the 'id' property must be set.

const DB_NAME  = 'nimnote'
const STORE    = 'notes'
const ID_REGEX = /^[a-zA-Z0-9_-]{12}$/

/** Class ********************************************************************/

export default class localNotes {
  static #dbPromise = null
  static #listeners = new Set()
  static #channel   = new BroadcastChannel(DB_NAME)
  static {                                     // other tabs' changes
    localNotes.#channel.onmessage = e => localNotes.#call(e.data)
  }

  // Open database (once), and return a promise for the connection.
  static #db() {
    if (localNotes.#dbPromise) { return localNotes.#dbPromise }
    localNotes.#dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE, { keyPath: 'id' })
      }
      req.onblocked = () => {
        console.warn('IndexedDB open blocked by another tab')
      }
      req.onsuccess = () => {
        const db = req.result
        db.onversionchange = () => { // let another tab's upgrade proceed
          db.close()
          localNotes.#dbPromise = null
        }
        resolve(db)
      }
      req.onerror = () => reject(req.error)
    }).catch(e => {
      localNotes.#dbPromise = null // allow retry on next call
      throw e
    })
    return localNotes.#dbPromise
  }

  // Run a request against the object store, resolve with its result.
  //
  // To do several requests in one transaction, make the later ones from
  // callbacks of earlier ones and pass the result to setResult(); fn(store,
  // setResult).
  static #request(mode, fn) {
    return localNotes.#db().then(db => new Promise((resolve, reject) => {
      let result
      const tx  = db.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE), value => { result = value })
      tx.oncomplete = () => resolve(result ?? req?.result)
      tx.onabort    = () => reject(tx.error)
    }))
  }

  // Register callback fn(note) which is invoked whenever a note created /
  // updated / deleted. On delete, callback is given a note tombstone: { id,
  // deleted: true }. Returns a function which unregisters the callback.
  static onChange(fn) {
    localNotes.#listeners.add(fn)
    return () => localNotes.#listeners.delete(fn)
  }

  static #call(note) {
    for (const fn of localNotes.#listeners) {
      try { fn(note) } catch (e) { console.error(e) }
    }
  }

  static #notify(note) {                       // this tab + all other tabs
    localNotes.#call(note)
    localNotes.#channel.postMessage(note)
  }

  // Resolves to note, or null if not found. Rejects on other IndexedDB errors.
  static get(id) {
    if (!ID_REGEX.test(id ?? '')) {
      throw new TypeError(`Invalid note id '${id}'`)
    }
    return localNotes.#request('readonly', s => s.get(id))
      .then(note => note === undefined ? null : note)
  }

  // Resolves to note written locally on success. Rejects on failure.
  //
  // If 'prevUpdated' is given, checks if it differs from local note's
  // 'updated' value before writing note. If they differ, the local note is not
  // overwritten (it has been updated by user during the server roundtrip, so
  // local version is now the most current).---Instead write only the `synced`
  // value from the server to the local note. Crucially, also keep `dirty:
  // true` set on the local note, so that the next sync will push the note
  // again.
  static set(note, prevUpdated) {
    if (!ID_REGEX.test(note?.id ?? '')) {
      throw new TypeError(`Invalid note id '${note.id}'`)
    }
    const func = prevUpdated === undefined
      ? (s, setResult) => { s.put(note); setResult(note) }
      : (s, setResult) => {
        s.get(note.id).onsuccess = e => {
          const cur = e.target.result
          const out = cur && cur.updated !== prevUpdated
            ? { ...cur, synced: note.synced }  // keep local (keeps 'dirty')
            : note                             // keep remote (drops 'dirty')
          s.put(out)
          setResult(out)
        }
      }
    return localNotes.#request('readwrite', func)
      .then(note => { localNotes.#notify(note); return note })
  }

  // Resolves to the resulting note. Rejects on failure. Autoupdates 'created',
  // 'updated' and 'dirty' properties, and makes sure that 'text' is set.
  //
  // Update or create note. Unspecified properties retain any previous value.
  // If the given values are identical to previously stored ones, nothing is
  // written.
  //
  // Properties 'created' and 'updated' are set to current time, unless given.
  // If note is modified, then 'updated', and 'dirty: true' are set, 'created'
  // is added only if missing. If user specifies either, then that specified
  // value is used instead.
  //
  // Delete a property by giving a nullish property value. (Properties
  // 'created', 'updated' and 'dirty' cannot be deleted.)
  static update(note) {
    if (!ID_REGEX.test(note?.id ?? '')) {
      throw new TypeError(`Invalid note id '${note.id}'`)
    }
    return localNotes.#request('readwrite', (store, setResult) => {
      store.get(note.id).onsuccess = e => {
        const old = e.target.result
        if (old && Object.keys(note).every(    // if all values unchanged
          k => (old[k] ?? null) === (note[k] ?? null)
            || ((k === 'created' || k === 'updated') && note[k] == null))) {
          return setResult(old)                //   return old note
        }
        const merged = { ...old, ...note }
        for (const k in merged) {              // delete nullish values
          if (merged[k] == null) { delete merged[k] }
        }
        const now = Date.now()
        merged.text    ??= ''
        merged.created ??= old?.created ?? now
        merged.updated   = note.updated ?? now
        merged.dirty     = true
        store.put(merged)
        store.transaction.addEventListener('complete',
          () => localNotes.#notify(merged))
        setResult(merged)
      }
    })
  }

  // Resolves to undefined on success. Rejects on failure. Deleting a note
  // which does not exist is not an error.
  static delete(id) {
    if (!ID_REGEX.test(id ?? '')) {
      throw new TypeError(`Invalid note id '${id}'`)
    }
    return localNotes.#request('readwrite', s => s.delete(id))
      .then(() => { localNotes.#notify({ id, deleted: true }) })
  }

  // Resolves to set of matching note id:s.
  static list(regex) {
    if (regex != null) {                       // strip /y or /g flags
      regex = RegExp(regex, regex.flags.replace(/[gy]/g, ''))
    }
    return localNotes.#db().then(db => new Promise((resolve, reject) => {
      const ids = new Set()
      const tx  = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).openCursor()
      req.onsuccess = () => {
        const cursor = req.result
        if (!cursor) { return }
        if (regex == null || regex.test(cursor.value.text ?? '')) {
          ids.add(cursor.key)
        }
        cursor.continue()
      }
      tx.oncomplete = () => resolve(ids)
      tx.onabort    = () => reject(tx.error)
    })).catch(cause => {
      throw new TypeError("Can't list local notes", { cause })
    })
  }
}

//EOF
