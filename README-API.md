<!--
Author: Zrajm
Favicon: ../www/baremark.svg
License: <a href="https://gnu.org/licenses/gpl-2.0.html">GNU General Public License, version 2</a>.
Created: 2026-10-15 01:09:58+02:00
Updated: 2026-10-27 17:02:51+01:00
-->

# Nimnote API

> This API is intentionally kept very simple. Both client and server are meant
> to have a complete copy of the current data, and therefore any search, tags
> etc. are the responsibility of the client, and are expected to be implemented
> client-side only. **NOTE: *This API is still in beta, and might change.***

<toc upto=2 class=toc>

This is a REST API for general-purpose JSON storage. Request and response
bodies, when present, always consist of a single UTF-8 encoded JSON object.
Responses all have `Content-Type: application/json`. The server currently
ignores any client-provided `Accept` header (since responses are always JSON).

**NOTE: *This API is currently in beta, and might still change.***---The basic
architecture is expected to remain the same, however, the server may enforce
stricter JSON property names and values in the future. Do not expect property
names/values other than those described in this document to work!


[API calls]: #api-calls
# API Calls

The API endpoint is `api/notes`; the HTTP method and query string define what
type of action the server will take. The query string is either `id={id}` or
empty (depending on the call). The request body, when used, always contains a
JSON description of the (whole) note being modified (the only exception to this
is that an `id` property may not be present in the request body when
[creating][create] a note).

| Does     | Method   | Query     | Body | On Success       | Response           |
|----------|----------|-----------|------|------------------|--------------------|
| [List]   | `GET`    | –         | –    | `200 OK`         | list, newest first |
| [Get]    | `GET`    | `id={id}` | –    | `200 OK`         | note               |
| [Create] | `POST`   | –         | note | `201 Created`    | note               |
| [Update] | `PUT`    | `id={id}` | note | `200 OK`         | note               |
| [Delete] | `DELETE` | `id={id}` | –    | `204 No Content` | –                  |


[list]: #list
## List

`GET` request, no query string, no request body.

On success, returns status `200 OK` and a JSON object with a `list` property,
the value of which is an array of objects containing note info. Each element of
this array is an object with two properties: `id` and `updated`. The array
values are sorted by the `updated` value, in descending order (newest first).

The listed `updated` property reflects the `updated` value of the corresponding
note, unless the note *does not have* an `updated` property, in which case it
reflects the time when the note was last modified on the server.

<div></div>

**Client sync procedure:** The client should fetch the list of notes on the
server, compare the `updated` timestamp for the local and remote version of
each note, and do the following:

- If local & remote have same timestamp → do nothing
- If local note doesn't exist on server → push to server
- If local note is newer → push to server
- If remote note doesn't exist locally → fetch from server
- If remote note is newer:
  <ul style="margin-top:0">
    <li>and local note is unedited → fetch from server</li>
    <li>but local note is modified → conflict</li>
  </ul>

<div></div>

Prettified example listing:

```
{
  "list": [
    { "id": "fhXt0qjgDMs", "updated": 1792475078800 },
    { "id": "s3bPvB7pED3", "updated": 1787335860241 },
    ...
  ]
}
```

Using `curl`:

```
# curl -iu"$USER:$PASSWORD" \
  -XGET "https://$SERVER/nimnote/api/notes"
HTTP/2 200
content-type: application/json
accept-ranges: bytes
content-length: 55
date: Tue, 20 Oct 2026 05:44:40 GMT
server: lighttpd/1.4.63

{"list":[{"id":"fhXt0qjgDMs","updated":1792475078800}]}
```

Running the script directly from the server command line:

```
# REMOTE_USER="$USER" ./api/notes
Status: 200 OK
Content-Type: application/json

{"list":[{"id":"fhXt0qjgDMs","updated":1792475078800}]}
```

**FUTURE:** Additional properties may be added to the root level of the JSON
response, and a query string may be added to the request to allow for paginated
index listing. The behavior described here is not expected to change, however.
(Just make sure your client doesn't choke if you get a little more data than
expected and you should be good.)


[get]: #get
## Get

`GET` request, query string `id={id}`, no request body.

On success, returns status `200 OK` and a JSON response containing the
requested note object.

On failure, returns status `400 Bad Request` if the `id` value is badly
formatted or not provided, or status `404 Not Found` if the given note does not
exist on the server.

<div></div>

Using `curl`:

```
# curl -iu"$USER:$PASSWORD" \
  -XGET "https://$SERVER/nimnote/api/notes?id=fhXt0qjgDMs"
HTTP/2 200
content-type: application/json
accept-ranges: bytes
content-length: 84
date: Tue, 20 Oct 2026 05:44:39 GMT
server: lighttpd/1.4.63

{"created":1792475078800,"id":"fhXt0qjgDMs","text":"Hello!","updated":1792475078800}
```

Running the script directly from the server command line:

```
# REMOTE_USER="$USER" QUERY_STRING='id=fhXt0qjgDMs' ./api/notes
Status: 200 OK
Content-Type: application/json

{"created":1792475078800,"id":"fhXt0qjgDMs","text":"Hello!","updated":1792475078800}
```


[create]: #create
## Create

`POST` request, no query string, request body is a JSON object with the desired
note properties, except `id`.

On success, returns status `201 Created` and a JSON response containing the
newly created note object. The response includes a (random) server-generated
`id` property which is used to refer to the note in future communication.

On failure, returns status `400 Bad Request` if the `id` value is badly
formatted, not provided, or if there's a mismatch between the `id` values in
the query string and the request body, or status `409 Conflict` if the server
fails to allocate a unique `id` for the new note (something that should never
happen).

<div></div>

Using `curl`:

```
# curl -iu"$USER:$PASSWORD" \
  -XPOST "https://$SERVER/nimnote/api/notes" \
  --data '{"created":1792475078800,"text":"Hello!","updated":1792475078800}'
HTTP/2 201
content-type: application/json
content-length: 84
date: Tue, 20 Oct 2026 05:44:38 GMT
server: lighttpd/1.4.63

{"created":1792475078800,"id":"fhXt0qjgDMs","text":"Hello!","updated":1792475078800}
```

Running the script directly from the server command line:

```
# REQ='{"created":1792475078800,"text":"Hello!","updated":1792475078800}'
# echo "$REQ" | \
  REMOTE_USER="$USER" CONTENT_LENGTH="${#REQ}" REQUEST_METHOD=POST ./api/notes
Status: 201 Created
Content-Type: application/json

{"created":1792475078800,"id":"fhXt0qjgDMs","text":"Hello!","updated":1792475078800}
```


[update]: #update
## Update

`PUT` request, query string `id={id}`, request body is a JSON object with the
desired note properties. (The `id` property must be the same in both the query
string and the request body.) The note provided in the request replaces the
server-side version of the note; any properties present in the note on the
server, but missing from the request body, are deleted.

On success, returns status `200 OK` and a JSON response containing the new note
object, that is, the response returned is identical to the request.

On failure, returns status `400 Bad Request` if the `id` value is badly
formatted, not provided, or if there's a mismatch between the `id` values in
the query string and the request body, or status `404 Not Found` if the given
note does not exist on the server.

The client is responsible for providing and updating all note properties,
including the timestamps for `created` and `updated`. (The `created` property
should remain unchanged, while `updated` should reflect the time at which the
user last modified the note.)

<div></div>

Using `curl`:

```
# curl -iu"$USER:$PASSWORD" \
  -XPUT "https://$SERVER/nimnote/api/notes?id=fhXt0qjgDMs" --data \
  '{"created":1792475078800,"id":"fhXt0qjgDMs","text":"Hi!","updated":1792475081414}'
HTTP/2 200
content-type: application/json
content-length: 81
date: Tue, 20 Oct 2026 05:44:41 GMT
server: lighttpd/1.4.63

{"created":1792475078800,"id":"fhXt0qjgDMs","text":"Hi!","updated":1792475081414}
```

Running the script directly from the server command line:

```
# REQ='{"created":1792475078800,"id":"fhXt0qjgDMs","text":"Hi!","updated":1792475081414}'
# echo "$REQ" | \
  REMOTE_USER="$USER" CONTENT_LENGTH="${#REQ}" QUERY_STRING='id=fhXt0qjgDMs' \
  REQUEST_METHOD=PUT ./api/notes
Status: 200 OK
Content-Type: application/json

{"created":1792475078800,"id":"fhXt0qjgDMs","text":"Hi!","updated":1792475081414}
```


[delete]: #delete
## Delete

`DELETE` request, query string `id={id}`, no request body.

On success, returns status `204 No Content` and no response body.

On failure, returns status `400 Bad Request` if the `id` value is badly
formatted or not provided, or status `404 Not Found` if the given note does not
exist on the server.

<div></div>

Using `curl`:

```
# curl -iu"$USER:$PASSWORD" \
  -XDELETE "https://$SERVER/nimnote/api/notes?id=fhXt0qjgDMs"
HTTP/2 204
content-type: application/json
date: Tue, 20 Oct 2026 05:44:42 GMT
server: lighttpd/1.4.63
```

Running the script directly from the server command line:

```
# REMOTE_USER="$USER" QUERY_STRING='id=fhXt0qjgDMs' \
  REQUEST_METHOD=DELETE ./api/notes
Status: 204 No Content
Content-Type: application/json
```


[note properties]: #note-properties
# Note Properties

Each note object has the properties: `created`, `id`, `text` and `updated`.
(The `id` property is generated by the server when [creating][create] a note,
all other properties are set by the client.)

**NOTE:** The API backend currently stores and returns *all properties*
specified by the client in a server request (even those not described in this
document). This is subject to change. *Do not rely on properties other than
those described in this document.*


[special properties]: #special-properties
## Special Properties

There are two special properties: `id` and `updated`. These are the only
properties included when [listing][list] notes, and `id` is the only one which
may be provided as a parameter in a request URL.

- `id` (string): Unique note identifier string---This is an 11-character,
  URL-safe, base64-encoded string which encodes 66 (sic!) bits of randomness.
  (It can only contain the characters a--z, A--Z, 0--9, _ and -.) The `id` is
  generated by the server when the note is first [created][create], and each
  note has its own unique and unchangeable `id` which persists throughout its
  lifetime.---If a client needs a temporary `id` to refer to a note locally
  before the note is pushed to the server, make sure to choose an id which does
  not collide with the server-assigned `id` values.)
- `updated` (integer): Note modification time---This is a Javascript-style
  timestamp (that is, expressed in *milli*seconds since 1970-01-01 00:00:00
  UTC, just like the output of Javascript's `Date.now()` function). The client
  is expected to provide this value when creating the note, and a new value on
  each subsequent update. If a note has no `updated` property, the note
  [listing][list] will instead show the time the server last modified the note
  (the note itself will still not contain an `updated` property).


[common properties]: #common-properties
## Common Properties

Apart from the above, a client may provide properties with any name (not just
those listed in this document). However, this may change in the future, and it
is recommended that clients only use the property values and names described
here.

- `created` (integer): Note creation time---This should be provided when first
  creating a note, and then kept unmodified. The format is the same as for
  `updated`. The client is expected to provide this value when creating the
  note, and (without modifying it) on each subsequent note update.
- `tags` **(NOT IMPLEMENTED, RESERVED FOR FUTURE USE.)** (optional property;
  array of strings): Note tags. Short strings which should not contain spaces
  (for example, `klingon` or `language-studies`).
- `text` (UTF-8 string): Note text---This is the main body of a note. Content
  is expected to be Markdown formatted.


[converting timestamps]: #converting-timestamps
# Converting Timestamps

The shell command `date +%s%3N` can be used to generate the
milliseconds-since-the-epoch timestamps used by `created` and `updated`. To do
the opposite---generate a readable date/time from a millisecond epoch---a
slightly longer command is required:

```
date --rfc-3339=ns -d"@$(echo 'scale=3; 1792483973311 / 1000'|bc -l)"
```

Or, if you don't care about sub-second precision:

```
date --rfc-3339=ns -d"@$((1792483973311 / 1000))"
```


[future]: #future
# FUTURE

A few things are likely to happen.

* Login currently uses Basic Auth---this will most likely change to a separate,
  token-based login API (using `api/login` endpoint). This would allow loading
  of the web app, even for a user who hasn't logged in.
* Additional API calls for partial updating of notes will probably be added at
  some point. This would allow updates to be sent by sending parts of a note,
  rather than the whole thing, and would allow for continuous saving. (This
  might use the request method `PATCH` and/or possibly its own API endpoint.)
* Pagination will probably be added to the note listing. This would mean the
  addition of a query string and new fields in the server response. This would
  allow the client to chunk the loading of notes, if so desired.
* Some API to allow the client to fetch recently updated notes from the server,
  possibly using a `since={timestamp}` URL parameter. (Currently, notes are
  only synchronized when loading/reloading the web page.)

<!--EOF-->
