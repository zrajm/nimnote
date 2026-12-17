// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

const API_URL = 'api/notes'
const FETCH_TIMEOUT_MS = 15_000                // 15 seconds

/** Error Class **************************************************************/

// `message` is a string, or an object from parsed Nimnote API response
// (`message` from this object is used, or if missing then `status` and
// `statusText` is used for "HTTP error <status> <statusText>" instead).
//
// Options (2nd arg) may contain `cause` (an originating error, see Error()),
// `noteId` and `url` (the invoked URL).
//
// SyncError properties: `message`, `body` (original `message` if object or
// null), and (if given) `cause`, `noteId` and `url`.
//
// Typical error from Nimnote API:
// {
//   status:     400,
//   statusText: "Bad Request",         // standard
//   message:    "Invalid 'id' value",  // human-written
// }
export class SyncError extends Error {
  static { this.prototype.name = 'SyncError' }
  constructor(message, { cause, noteId, url } = {}) {
    const body = message && typeof message == 'object' ? { ...message } : null
    const { status, statusText } = body ?? {}
    message = (body ? body.message : message) ||
      ['HTTP error', status, statusText].filter(x => x).join(' ')
    super(message, cause ? { cause } : {})
    Object.assign(this, { status, body, noteId, url })
  }
}

/** Functions ****************************************************************/

// Object to query string:
// { q: "hello world", page: 2, skip: undefined } -> ?q=hello%20world&page=2
function encodeParams(obj) {
  const param = Object.keys(obj)
    .filter(k => obj[k] != null)
    .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
    .join('&')
  return (param && '?') + param
}

// Returns promise that resolves to JSON.
async function request(method, params = {}, note) {
  const url = API_URL + encodeParams(params)
  const id = params?.id ?? note?.id
  const err = { noteId: id, url }              // nullish 'noteId' for list()
  let reply, text, body
  try {
    reply = await fetch(url, {
      method,
      headers: {
        "Accept"      : "application/json",
        "Content-Type": "application/json",
      },
      body: note != null ? JSON.stringify(note) : null,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    text = await reply.text()
  } catch (cause) {
    throw new SyncError(
      cause?.name === 'TimeoutError' ? 'Request timed out' : 'Network error',
      { ...err, cause })
  }
  if (/^#!/.test(text)) { throw new SyncError('Source code in response', err) }
  try {
    body = text ? JSON.parse(text) : null      // must be '' or JSON
  } catch {
    if (reply.ok) { throw new SyncError('Invalid JSON in response', err) }
  }
  if (!reply.ok) {
    if (typeof body !== 'object' || Array.isArray(body)) { body = null }
    throw new SyncError({ ...body, status: reply.status }, err)
  }
  if (id && id !== body?.id) {                 // for all but list()
    throw new SyncError(`Bad note ID '${body?.id ?? 'none'}' in response`, err)
  }
  return body                                  // object or null
}

// Return obj, or throw if any value is nullish or ''.
function mustHave(obj) {
  for (const [name, value] of Object.entries(obj)) {
    if (value == null || value === '') {
      throw new SyncError(`Missing '${name}' value`, { noteId: obj.id })
    }
  }
  return obj
}

/** Main Object **************************************************************/

export default {
  create: async note  => request('POST',   mustHave({ id: note?.id }), note),
  get   : async id    => request('GET',    mustHave({ id           })),
  update: async note  => request('PUT',    mustHave({ id: note?.id }), note),
  delete: async id    => request('DELETE', mustHave({ id           })),
  list  : async since => request('GET',             { since        }).catch(
    err => {
      throw new SyncError("Can't list notes on server", { cause: err })
    }),
}

//EOF
