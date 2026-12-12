// -*- mode: js; js-indent-level: 2; -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.

const API_URL = 'api/notes'

// Typical error from Nimnote API:
// {
//   status:     400,
//   statusText: "Bad Request",         // standard
//   message:    "Invalid 'id' value",  // human-written
// }
export class SyncError extends Error {
  constructor(body, noteId) {
    const { message, status, statusText } = body ?? {}
    super(typeof body === 'string' ? body : message ??
          ['HTTP error', status, statusText].filter(x => x).join(' '))
    Object.assign(this, { name: 'SyncError', status, body, noteId })
  }
}

// Object to query string:
// { q: "hello world", page: 2, skip: undefined } -> q=hello%20world&page=2
function encodeParams(obj) {
  const param = Object.keys(obj)
    .filter(k => obj[k] != null)
    .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
    .join('&')
  return (param && '?') + param
}

// Returns promise that resolves to JSON.
async function request(method, params = {}, note) {
  const id = params?.id                        // 'undefined' for list()
  const url = API_URL + encodeParams(params)
  const reply = await fetch(url, {
    method,
    headers: {
      "Accept"      : "application/json",
      "Content-Type": "application/json",
    },
    body: note != null ? JSON.stringify(note) : null,
  })
  const text = await reply.text()
  if (/^#!/.test(text)) { throw new SyncError('Source code in response', id) }
  let body
  try {
    body = text ? JSON.parse(text) : null      // must be '' or JSON
  } catch {
    if (reply.ok) { throw new SyncError('Invalid JSON in response', id) }
  }
  if (!reply.ok) {
    if (typeof body !== 'object' || Array.isArray(body)) { body = null }
    throw new SyncError({ ...body, status: reply.status }, id)
  }
  return body                                  // object or null
}

// Return obj, or throw if any value is nullish or ''.
function mustHave(obj) {
  for (const [name, value] of Object.entries(obj)) {
    if (value == null || value === '') {
      throw new SyncError(`Missing '${name}' value`, obj.id)
    }
  }
  return obj
}

export default {
  list  : async since => request('GET',             { since        }),
  create: async note  => request('POST',   mustHave({ id: note?.id }), note),
  get   : async id    => request('GET',    mustHave({ id           })),
  update: async note  => request('PUT',    mustHave({ id: note?.id }), note),
  delete: async id    => request('DELETE', mustHave({ id           })),
}

//EOF
