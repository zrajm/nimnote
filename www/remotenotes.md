<!--
Author: Zrajm
Favicon: ../www/nimnote.svg
License: <a href="https://gnu.org/licenses/gpl-2.0.html">GNU General Public License, version 2</a>.
Created: 2026-12-08 12:21:57 +01:00
Updated: 2026-12-12 23:22:17 +01:00
-->


# `remoteNotes` Module

This is module for talking to Nimnote server. It a thin wrapper simplifying
Nimnote API calls. It lets the server do most of the error checking, but a
missing `id` parameter is subject to immediate rejection.

This is a promise-based module. On success it resolves with a note object (as
fetched from the server), on failure rejects with an error message (see
[Errors]).


# In Interactive Mode

To play around with `remoteNotes` yourself, and get a feel for how it works,
open the Nimnote web page, and then, in the browser console, you can do the
following. (All `remoteNotes` calls returns promises, hence we're using `await`
everywhere below.)


## Load `remoteNotes`

For debugging / experimenting in the browser console, import `remotenotes.js`
with:

~~~js
const { default: remoteNotes, SyncError } = await import('./www/remotenotes.js')
~~~

From inside Javascript program it is more prudent to use:

~~~js
import remoteNotes, { SyncError } from './www/remotenotes.js'
~~~


[Errors]: #errors
# Errors

`remoteNotes` rejects on failure. On plain network failures you'll get a
`TypeError`, for errors specific to this module you'll receive a `SyncError`
object. The `SyncError` object has the following properties:

+ `status`: HTTP status number. For client-side failures `status` is
  `undefined` (as there is no meaningful HTTP status).
+ `body`: For server errors, the body return by the server (e.g. `{ status:
  400, statusText: 'Bad Request', message: "Invalid 'id' value" }`). If server
  response wasn't from the API, then only `status` is set (e.g. `{ status: 502
  }`). For client-side failures, `body` is set to a simple string (e.g.
  `'Invalid JSON in response'`).
+ `noteId`: Note `id` of the specific note. For operations like `list()` (which
  does not handle a specific note), this is `undefined`. For client-side
  failures, `noteId` reflects the id in the call, or is `undefined` when no id
  was specified.
+ `message`: The `message` property as seen in the server response. This is a
  user-facing message, to be displayed in the GUI. If server response did not
  contain a JSON error message (e.g. if the server was misconfigured) then
  `message` will contain `HTTP error 502` (where `502` is the HTTP status
  returned by the server). For client-side failures, `message` has the same
  value as `body` (e.g. `'Invalid JSON in response'`).

To tell client-side and server-side failures apart, check `status`. (It is
`undefined` for a local failure, and a non-zero number failures originating on
the server.)


## List notes

**For a full list,** invoke `remoteNotes.list()` without arguments. This
returns a list that contains *all* living notes that currently exists on the
server (for this user). However, deleted notes / tombstones are not listed.

~~~
await remoteNotes.list()
// -> {
//      list: [
//        { id: "_dkgIa5Z6RVV", synced: 1791512018116 },
//        { id: "_S1AbpgYh5QG", synced: 1291411581500 },
//        { id: "_1kHbKmTaIy_", synced: 1791512001812 },
//        ...
//      ],
//      next: 1796731108500                               // FIXME
//    }
~~~

**For a partial list,** invoke `remoteNotes.list(SINCE)` with a timestamp. This
limits the list, and only includes notes that have been modified at or since
the given time. It also changes the server response to include `since` (the
value you provided), FIXME: `next` (the highest `synced` value---suitable for
use in the next `remoteNotes.list(SINCE)` invocation), and FIXME: `deleted` (a
list of the notes that was deleted since `since`).

~~~
yesterday = Date.now() - 24 * 60 * 60 * 1000  // = 24 hours ago
await remoteNotes.list(yesterday)
// -> {
//      list: [
//        { id: "wgoCG-ygiyhP", synced: 1796729931673 },
//        { id: "3K3OM_VRKhJy", synced: 1796730225353 },
//        { id: "_7HE5lGC4hy7", synced: 1796729228892 }
//      ],
//      deleted: [                                        // FIXME
//        { id: "vE6v54blCCSu", synced: 1796731108500 }
//      ],
//      next: 1796731108500,                              // FIXME
//      since: 1796644712695
//    }
~~~

FIXME: `next` and `deleted` are currently not implemented.


## Create Note

This saves a note on the server. The server returns the note, as submitted, but
with the with the additional property `synced` set. The client needs to save
this value and provide it when using `update` and `delete` in the future.

~~~
function randomNoteId() {
  const b64url = { '+': '-', '/': '_' }
  return btoa(String.fromCharCode(
    ...crypto.getRandomValues(new Uint8Array(9))
  )).replace(/[+\/]/g, c => b64url[c])
}

now  = Date.now()
note = await remoteNotes.create({
  id: randomNoteId(),
  created: now,
  updated: now,
  text: "New note!",
})
// -> {
//      created: 1796729350343,
//      id: "vE6v54blCCSu",
//      synced: 1796729350480,
//      text: "New note!",
//      updated: 1796729350343
//    }
~~~


## Get Note

Fetches a note. Attempting to fetch a deleted note results in `404 Not Found`,
which will show up as a promise rejected with `SyncError` with `status` 404.

~~~
await remoteNotes.get(note.id)
// -> {
//      created: 1796729350343,
//      id: "vE6v54blCCSu",
//      synced: 1796729350480,
//      text: "New note!",
//      updated: 1796729350343
//    }
~~~


## Update Note

Updates a note. After an update a new `synced` property is returned. FIXME: The
`synced` provided as input must match the current server value, or you'll get a
`409 Conflict` error. (This so that a client that haven't synced in a while
won't accidentally overwrite a note that has been updated by another client.)

~~~
note = await remoteNotes.update({
  ...note,
  updated: Date.now(),
  text: "New (updated) note!"
})
// -> {
//      created: 1796729943604,
//      id: "3K3OM_VRKhJy",
//      synced: 1796730083021,
//      text: "New (updated) note!",
//      updated: 1796730082728
//    }
~~~


## Delete Note

Deleting an already deleted note, returns the same tombstone again. Attempting
to delete a note that never existed returns `404 Not Found`.

~~~
await remoteNotes.delete(note.id)
// -> {
//      deleted: true,
//      id: "3K3OM_VRKhJy",
//      synced: 1796730225353
//    }
~~~

<!--EOF-->
