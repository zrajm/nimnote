<!--
Author: Zrajm
Favicon: ../www/baremark.svg
License: <a href="https://gnu.org/licenses/gpl-2.0.html">GNU General Public License, version 2</a>.
Created: 2026-10-15 01:09:58+02:00
Updated: 2026-11-03 16:36:27+01:00
-->

# Nimnote API 2

> This API is intentionally kept very simple. Both client and server are meant
> to have a complete copy of the current data, but any more advanced
> functionality is solely the responsibility of the client, and is expected to
> be implemented on the client-side only. **NOTE: *This API is still in beta,
> and might change.***

<toc heading=Content upto=2 class=toc>

This is a REST API for storing JSON Nimnote objects. It is a key-value storage
(where the key is a note `id`, and value a JSON object representing the note)
supporting all basic CRUD operations including: [creating][create],
[getting][get], [updating][update] and [deleting][delete] notes. There's also a
[listing][list] operation, used in initial fetching, and periodic syncing, of
notes.

Request and response bodies, when present, always consist of a single
UTF8-encoded JSON object. Server responses with a body have the header
`Content-Type: application/json`. Whether or not the client includes `Accept`
and `Content-Type` headers in the request is option, as the server responses
*always* are in JSON format.

<div></div>

As a matter of policy, *user data is considered sacred,* while server
data---which is under version control, and thus can always be recovered---is
thought of as expendable. Thus, if there are syncing conflicts, data from the
local client will always overwrite data already present on server.


[Anatomy of a Server-Side Note]: #anatomy-of-a-server-side-note
# Anatomy of a Server-Side Note

There are two types of note objects: *[\(living\) notes][note]* and *[note
tombstones][tombstone]*.

[note]: #note
[tombstone]: #tombstone

+ [#note] **Living notes** are currently existing and active notes. They have
  the properties: [`id`], [`text`], [`created`], [`updated`] and [`synced`].
  These properties are all set by the client, except for the `synced` property
  which is created/updated by the server when a note is [created][create],
  [updated][update] or [deleted][delete].
+ [#tombstone] **Note tombstones** represent deleted, inactive notes. They have
  the properties [`id`], [`deleted`] and [`synced`]. On deletion, all
  content-related properties are removed (retaining only the syncing properties
  `id` and `synced`) and `deleted: true` is added.---Tombstones exist to allow
  note deletions to propagate to all clients during sync in the same way as
  edits. (The `id`s of deleted notes are not reused for new notes. See also
  [FUTURE: undelete][undelete].)

Note example:

```json
{
  "created": 1793555563293,
  "id": "SpV4flgaxtKL",
  "synced": 1793555563507,
  "text": "Hello World!",
  "updated": 1793555563293
}
```


Tombstone example:

```json
{
  "deleted": true,
  "id": "SpV4flgaxtKL",
  "synced": 1793555566086
}
```


[properties]: #properties
## Properties

**NOTE:** Notes may only contain the properties (and [values][property values])
described in this document. Undocumented properties or values are rejected by
the server. Omitting required properties is likewise not allowed.---If a client
makes use of additional properties locally (for example, `dirty` for notes
which have been modified by the user) care should be taken not to include these
when pushing the note to the server.

Properties used in [note] and [tombstone] objects:

- [#id] `id` ([id-string]): Unique note identifier string---The `id` is
  provided by the client when the note is first [created][create], and each
  note has its own unique and unchangeable `id` which persists throughout its
  lifetime.
- [#text] `text` ([UTF8-string]): Note body text---This is the main text of the
  note. Content is expected to be Markdown formatted.
- [#deleted] `deleted` ([Boolean]): Marks a [tombstone]---If present, it is
  always set to `true`, and all other properties except `id` and `synced` are
  absent. This indicates that the note has been deleted. Such note tombstones
  are needed to propagate note deletions to all clients. (Notes that have been
  deleted in this fashion are not shown to the user.)
- [#created] `created` ([timestamp]): The time (according to the client) when
  the note was first created by the user---The client is expected to provide
  the same `created` value every time the note is pushed to the server.
- [#updated] `updated` ([timestamp]): The time (according to the client) when
  the user last edited the note---The client is expected to provide a new
  `updated` value whenever the note is pushed to the server.
- [#synced] `synced` ([timestamp]): The time (according to the server) when the
  note (or tombstone) object was last pushed to the server---This property is
  also returned when [listing notes][list], and is used for synchronizing notes
  between server and client. The server-side (rather than client) clock is used
  for consistency, so as to avoid a badly set clock messing up the sync.

**NOTE:** No property indicates the note title or name. *This is by design.*
Clients that desire a note title should use the first non-blank line of the
`text` property.

[`created`]: #created
[`deleted`]: #deleted
[`id`]: #id
[`synced`]: #synced
[`text`]: #text
[`updated`]: #updated


[property values]: #property-values
## Property Values

- [#boolean] **Boolean**---`true` or `false`. Used by the [`deleted`] property.
- [#id-string] **ID-string**---A random 12-character URL-safe base64-encoded
  string, containing 72 bits of randomness. (It can only contain upper and
  lower case A--Z, digits, underscore and hyphen, matching the regex
  `/^[a-zA-Z0-9_-]{12}$/`). Used by the [`id`] property.
- [#timestamp] **Timestamp**---An integer counting the milliseconds since the
  Unix epoch (1970-01-01 00:00:00 UTC), à la Javascript's `Date.now()`
  function. A timestamp may be negative (for dates before 1970). Used by the
  [`created`], [`updated`] and [`synced`] properties.
- [#utf8-string] **UTF8-string**---Any UTF-8 string. The value of these string
  properties are limited in size to a maximum 10 MiB (or 10,485,760 bytes).
  Used by the [`text`] property.

[boolean]: #boolean
[id-string]: #id-string
[timestamp]: #timestamp
[utf8-string]: #utf8-string


[timestamp conversions]: #timestamp-conversions
## Timestamp Conversions

Here are some shell commands working with [timestamps][timestamp] (GNU `date`
is assumed).

Output the current time as a timestamp:

```console
$ date +%s%3N
1792483973311
```

Convert timestamp to something human-readable:

```console
$ date --rfc-3339=ns -d"@$(echo 'scale=3; 1792483973311 / 1000'|bc -l)"
2026-10-20 10:12:53.311000000+02:00
```

Shorter command to do the same, using only second precision:

```console
$ date --rfc-3339=s -d"@$((1792483973311 / 1000))"
2026-10-20 10:12:53+02:00
```


[API calls]: #api-calls
# API Calls

API endpoint: `api2/notes`.

The HTTP method and query string specify what action the server will perform on
the given note.

| Does     | Method   | Query String         | Body | On Success    | Response       |
|----------|----------|----------------------|------|---------------|----------------|
| [List]   | `GET`    | [`?since=TIMESTAMP`] | –    | `200 OK`      | list, unsorted |
| [Get]    | `GET`    | `?id=ID`             | –    | `200 OK`      | note           |
| [Create] | `POST`   | `?id=ID`             | note | `201 Created` | note           |
| [Update] | `PUT`    | `?id=ID`             | note | `200 OK`      | note           |
| [Delete] | `DELETE` | `?id=ID`             | –    | `200 OK`      | note tombstone |

<div></div>

(For readability, server responses below are prettified & indented. The actual
server responses, however, contain no superfluous whitespace.)


[list]: #list
## List

`GET` request, optional query string `since=TIMESTAMP`, no request body.

If the query string `since=TIMESTAMP` is given, list note and tombstone objects
with a `synced` value equal to or newer than `TIMESTAMP` will be listed.
Without it all notes are listed. (The comparison is inclusive so t

On success, returns status `200 OK` and JSON response containing an object with
a `list` property, its value is an array containing objects with the [`id`] and
[`synced`] properties (one for each note/tombstone) on the server. This array
is *unsorted.*

On failure, returns status `400 Bad Request` if given a non-numeric `since`
value, or if *both* `since` and `id` are provided.

<div></div>

Using `curl`:

```console
$ curl -iu"$USER:$PASSWORD" \
  -XGET "https://$SERVER/nimnote/api2/notes"
HTTP/2 200
content-type: application/json
accept-ranges: bytes
content-length: 100
date: Sun, 01 Nov 2026 17:52:44 GMT
server: lighttpd/1.4.63

{
  "list": [
    { "id": "SpV4flgaxtKL", "synced": 1793555563507 },
    { "id": "EqW-2jd7cJgi", "synced": 1793555306798 }
  ]
}
```

And, using the `since` query string parameter:


```console
$ curl -iu"$USER:$PASSWORD" \
  -XGET "https://$SERVER/nimnote/api2/notes?since=1793555563507"
HTTP/2 200
content-type: application/json
accept-ranges: bytes
content-length: 77
date: Sun, 01 Nov 2026 17:52:47 GMT
server: lighttpd/1.4.63

{
  "list": [
    { "id": "SpV4flgaxtKL", "synced": 1793555563507 }
  ],
  "since": 1793555563507
}
```

Running the script directly from the server command line:

```console
$ REMOTE_USER="$USER" ./api2/notes
Status: 200 OK
Content-Type: application/json

{
  "list": [
    { "id": "SpV4flgaxtKL", "synced": 1793555563507 },
    { "id": "EqW-2jd7cJgi", "synced": 1793555306798 }
  ]
}
```


[get]: #get
## Get

`GET` request, query string `id=ID`, no request body.

On success, returns status `200 OK` and a JSON response containing the
requested note object. Fetching a [`deleted`] note will return a note
tombstone.

On failure, returns status `400 Bad Request` if the [`id`] value is badly
formatted or not provided, or if *both* `since` and `id` are given, or status
`404 Not Found` if the given note does not exist on the server.

<div></div>

Using `curl`:

```console
$ curl -iu"$USER:$PASSWORD" \
  -XGET "https://$SERVER/nimnote/api2/notes?id=SpV4flgaxtKL"
HTTP/2 200
content-type: application/json
accept-ranges: bytes
content-length: 114
date: Sun, 01 Nov 2026 17:52:43 GMT
server: lighttpd/1.4.63

{
  "created": 1793555563293,
  "id": "SpV4flgaxtKL",
  "synced": 1793555563507,
  "text": "Hello World!",
  "updated": 1793555563293
}
```

Running the script directly from the server command line:

```console
$ REMOTE_USER="$USER" QUERY_STRING='id=SpV4flgaxtKL' ./api2/notes
Status: 200 OK
Content-Type: application/json

{
  "created": 1793555563293,
  "id": "SpV4flgaxtKL",
  "synced": 1793555563507,
  "text": "Hello World!",
  "updated": 1793555563293
}
```


[create]: #create
## Create

`POST` request, query string `id=ID`, request body is a JSON object with the
desired note properties. The request must contain the properties [`id`],
[`text`], [`created`] and [`updated`] (the `id` property must be the same in
the query string and the request body).

On success, returns status `201 Created` and a JSON response containing the
newly created note object. This includes all the properties submitted in the
request, plus an added `synced` property with a value that reflects the time
the note was stored on the server.

On failure, returns status `400 Bad Request` if the `id` value is badly
formatted, not provided, or if there's a mismatch between the `id` in the query
string and the request body; returns status `409 Conflict` if a note, or
tombstone, with the given id already exists on the server.

The following Javascript function can be used to generate an [`id`] property
value.

```js
// Returns 12-char URL-safe base64 string (72 bits of randomness).
// Character set is [a-zA-Z0-9_-] (= 6 bits per character).
function randomNoteId() {
  const b64url = { '+': '-', '/': '_' }
  return btoa(String.fromCharCode(
    ...crypto.getRandomValues(new Uint8Array(9))
  )).replace(/[+\/]/g, c => b64url[c])
}
```

**NOTE:** In the examples below the `synced` property is not sent by the
client, but *is* returned in the server response.

<div></div>

Using `curl`:

```console
$ curl -XPOST "https://$SERVER/nimnote/api2/notes?id=SpV4flgaxtKL" \
  -iu"$USER:$PASSWORD" --data @- <<'EOF'
{
  "created": 1793555563293,
  "id": "SpV4flgaxtKL",
  "text": "Hello World!",
  "updated": 1793555563293
}
EOF
HTTP/2 201
location: ?id=SpV4flgaxtKL
content-type: application/json
content-length: 114
date: Sun, 01 Nov 2026 17:52:43 GMT
server: lighttpd/1.4.63

{
  "created": 1793555563293,
  "id": "SpV4flgaxtKL",
  "synced": 1793555563507,
  "text": "Hello World!",
  "updated": 1793555563293
}
```

<div></div>

Running the script directly from the server command line:

```console
$ REQ='{
  "created": 1793555563293,
  "id": "SpV4flgaxtKL",
  "text": "Hello World!",
  "updated": 1793555563293
}'
$ echo "$REQ" | REMOTE_USER="$USER" CONTENT_LENGTH="${#REQ}" \
  QUERY_STRING='id=SpV4flgaxtKL' REQUEST_METHOD=POST ./api2/notes
Status: 201 Created
Location: ?id=SpV4flgaxtKL
Content-Type: application/json

{
  "created": 1793555563293,
  "id": "SpV4flgaxtKL",
  "synced": 1793555563507,
  "text": "Hello World!",
  "updated": 1793555563293
}
```


[update]: #update
## Update

`PUT` request, query string `id=ID`, request body is a JSON object with the
desired note properties. The request must contain the properties [`id`],
[`text`], [`created`], [`updated`] and [`synced`] (the `id` property must be
the same in the query string and the request body).

The `synced` property provided in the request is ignored by the server, but is
required so that the client can send the whole note.

On success, returns status `200 OK` and a JSON response containing the new,
updated note object. This includes all the properties submitted in the request,
while the `synced` property returned is updated to reflect the time the note
was stored on the server.

On failure, returns status `400 Bad Request` if the `id` value is badly
formatted, not provided, or if there's a mismatch between the `id` values in
the query string and the request body, or status `404 Not Found` if the given
note does not exist on the server.

<div></div>

**NOTE:** In the examples below the `synced` property *is* sent by the client,
but a new, updated value is returned by the server.

<div></div>

Using `curl`:

```console
$ curl -XPUT "https://$SERVER/nimnote/api2/notes?id=SpV4flgaxtKL" \
  -iu"$USER:$PASSWORD" --data @- <<'EOF'
{
  "created": 1793555563293,
  "id": "SpV4flgaxtKL",
  "synced": 1793555563507,
  "text": "Hello New World!",
  "updated": 1793555564873
}
EOF
HTTP/2 200
content-type: application/json
content-length: 118
date: Sun, 01 Nov 2026 17:52:45 GMT
server: lighttpd/1.4.63

{
  "created": 1793555563293,
  "id": "SpV4flgaxtKL",
  "synced": 1793555565052,
  "text": "Hello New World!",
  "updated": 1793555564873
}
```

Running the script directly from the server command line:

```console
$ REQ='{
  "created": 1793555563293,
  "id": "SpV4flgaxtKL",
  "synced": 1793555563507,
  "text": "Hello New World!",
  "updated": 1793555564873
}'
$ echo "$REQ" | REMOTE_USER="$USER" CONTENT_LENGTH="${#REQ}" \
  QUERY_STRING='id=SpV4flgaxtKL' REQUEST_METHOD=PUT ./api2/notes
Status: 200 OK
Content-Type: application/json

{
  "created": 1793555563293,
  "id": "SpV4flgaxtKL",
  "synced": 1793555565052,
  "text": "Hello New World!",
  "updated": 1793555564873
}
```


[delete]: #delete
## Delete

`DELETE` request, query string `id=ID`, no request body.

On success, returns status `200 OK` and a JSON response containing a tombstone
object for the deleted note. The tombstone object only retains `id` and
`synced` values of the original note, and adds [`deleted: true`][`deleted`]
property.

Note tombstones are used to propagate the deletion to other clients during
sync. Currently the tombstones are kept around indefinitely, but this might
change in the future. Notes which have been deleted are not shown in the user
interface.

On failure, returns status `400 Bad Request` if the `id` value is badly
formatted or not provided, or status `404 Not Found` if the given note does not
exist on the server.

<div></div>

Using `curl`:

```console
$ curl -iu"$USER:$PASSWORD" \
  -XDELETE "https://$SERVER/nimnote/api2/notes?id=SpV4flgaxtKL"
HTTP/2 200
content-type: application/json
content-length: 59
date: Sun, 01 Nov 2026 17:52:46 GMT
server: lighttpd/1.4.63

{
  "deleted": true,
  "id": "SpV4flgaxtKL",
  "synced": 1793555566086
}
```

Running the script directly from the server command line:

```console
$ REMOTE_USER="$USER" QUERY_STRING='id=SpV4flgaxtKL' \
  REQUEST_METHOD=DELETE ./api2/notes
Status: 200 OK
Content-Type: application/json

{
  "deleted": true,
  "id": "SpV4flgaxtKL",
  "synced": 1793555566086
}
```


[future]: #future
[undelete]: #undelete
# FUTURE

A few things are likely to happen.

* Login currently uses Basic Auth---this will most likely change to a separate,
  token-based login API (using `api2/login` endpoint). This would allow loading
  of the web app, even for a user who hasn't logged in.
* Additional API calls for partial updating of notes will probably be added at
  some point. This would allow updates to be sent by sending parts of a note,
  rather than the whole thing, and would allow for continuous saving. (This
  might use the request method `PATCH` and/or possibly its own API endpoint.)
* [#undelete] Undelete might be added. Undeleting would resurrect a previously
  deleted note (reusing its original `id`).

<!--EOF-->
