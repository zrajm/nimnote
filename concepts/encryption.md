<!--
Favicon: ../www/baremark.svg
License: <a href="https://gnu.org/licenses/gpl-2.0.html">GNU General Public License, version 2</a>.
Author: Zrajm
Created: 2026-11-27 17:24:52 +01:00
Updated: 2026-11-28 00:42:27 +01:00
-->

# Note Encryption

> This is an outline for a possible approach to server-side note encryption. In
> this schema, the sharing client responsible for all encryption/decryption,
> while the server only handles encrypted data (and is unable to decrypt
> anything on its own).---This schema is inspired by programs like *Bitwarden,
> Standard Notes* and *1Password.* (This depends on [Blob
> Storage](./blob.html).)

<toc heading=Contents class=toc>

-------------------------------------------------------------------------------

# Encryption-Related Data

These are the keys and other snippets of information needed for
encryption/decryption. All of these are created by the client.


## Client-Side Data

The following pieces of data are only stored on the client.

1. **Password** (never leaves client) -- Used to generate **authkey** and
   **KEK**.
2. **KEK** (never leaves client) -- Used to decrypt the **Master Key** (fetched
   from the server).
3. **Authkey** (sent to server, but not stored there) -- This is the 'API
   password' it sent to the server when logging in. The server hashes it and
   compares it to a previously stored hash, then immediately throws it away.


## Server-Stored Data

All pieces of information stored on the server is encrypted in such a way that
it can only be decrypted by the client.

4. **Master Key** (encrypted with **KEK**) -- This is used to decrypt
   individual **note keys**. The decrypted **master key** is only kept in
   client memory, never written to `localStorage` or `indexDB` or similar.
5. **Salt & KEK and Authkey parameters** -- These are used (together with the
   user's password) to generate the **KEK** and **Authkey.** These are fetched
   from server in pre-login call. (These are non-sensitive and are not
   encrypted.)
6. **Note key** (encrypted with **master key**) -- This is a data encryption
   key used to decrypt an individual note. Each note has its own **note key**.
7. **Note** (encrypted with Note Key) -- This is the actual note data (and
   metadata).


# Optional -- Password Reset

Optionally, a **recovery key** (a second copy of the **master key** encrypted
with a recovery phrase) could also be stored on the server. The recovery phrase
would be shown to the user at sign up, and if they ever lost their password
they could use this to login and restore their session).


# Optional -- Sharing Notes

If there's need for multiple users to work on the same note, then another layer
of indirection is needed. For this to work, each Nimnote user needs to have an
asymmetric key pair, with both keys stored on the server. The **public key**
needs to be unencrypted (and fetchable by all users), while the **private key**
should to be encrypted with the user's **master key** (and only fetchable by
the user in question).

After that, either the **note key** is encrypted using a **group key,** which
is in turn made available from the server for all users that the note is shared
with. (The **group key** is encrypted individually for each user using that
user's **public key.**)

Or, alternately, the **note key** is directly encrypted (without a **group
key** in the middle) with the public key of each user that the note is shared
with.


# Optional -- Chunked Encryption

Notes above a certain size should be split into chunks which are encrypted
separately. These chunks should be of variable since (so that the deletion of a
few lines just shrinks a chunk a little). This would allow partial updates of a
note (lessening latency/bandwidth problems for large notes).


# Dataflows


## Server Authentication

When a client authenticates with the API, it sends something like this:

~~~http
POST /login
Content-Type: application/json

{
  "user": "user@example.com",
  "authKey": "<base64-encoded 32 bytes>"
}
~~~

The server treats 'authKey' like a password, that is, it is hashed and compared
to the corresponding hashed password in the database. If it matches, it
responds something like:

~~~http
{
  "token": "<opaque session token>",
  "masterKey": "<base64>"
}
~~~

After that, the client uses the HTTP header `Authorization: Bearer <token>` to
send the token to the server with each request.


## User Login

+ Client fetches pre-login parameters for the user from server.
+ Client generates Authkey and KEK.

The pre-login parameters are non-sensitive. It consists of the salt, and KDF
algorithm and parameters to use. No password in needed to obtain these, but in
order not to make the pre-login a vector for outsiders to find out which users
exist on the system, it should return a plausible (and deterministic) also for
non-existing users.

Authkey and KEK (Key Encryption Key) are created using the pre-login parameters
and the password. Internally a Root Key is generated using a slow-running Key
Derivation Function [KDF] (e.g. Argon2id), and then the Authkey and KEK is
derived from that (using HKDF?), but this Root Key is then discarded.


## Password change

+ Get new password.
+ Client generate new salt & KDF params.
+ Client generate new Authkey and KEK (using new password, salt and KDF
  params).
+ Client re-encrypt Master Key with new KEK.
+ Client pushes username, salt, Authkey and encrypted Master Key to server.
+ Server verifies that salt and KDF params are adequate.
+ Server stores username, salt, KDF params, Authkey hash (throwing away
  plaintext), and encrypted Master Key.


## Create Account

+ Get password & username.
+ Get new password.
+ Client generate new salt & KDF params.
+ Client generate new Authkey and KEK (using new password, salt and KDF
  params).
+ Create new (random) Master Key.
+ Client encrypt Master Key with KEK.
+ Client pushes username, salt, Authkey and (encrypted) Master Key to server.
+ Server verifies that salt and KDF params are adequate.
+ Server stores username, salt, KDF params, Authkey hash (throwing away
  plaintext), and encrypted Master Key.


## Note Key

Each note has a random Note Key (a DEK or data-encryption-key) which is used to
encrypt/decrypt that note. When fetching a note, Note Key (encrypted with the
Master Key) is also returned. Using a separate Note Key to encrypt the note
(rather than just using the Master Key directly) means that the Note Key may be
shared without having to share a key for All The Notes.

The response, with encryption, might look something like this.

~~~http
ID: Y-H55aCXeQOP
Synced: 1795705723135
Key: =](_k])`^B{/[;.3]d}D~=^M9D*gwoyUJPG+Np*R~kV9:...

8`dz[C&|}s"]rT|ZWs"28{d(-kPIFq>8x?@hy\nZ6`^{M)XG!%$ME/~|M=,*
bsEQ_abbKZ~ER]2hc4q>:Otn-7]LJI`%EJk?tgww(oN<_l+t+:k,;mRKNQ<n
p!GT]6}Ob\"^|Uiqt#)\udjTvD*p;?V~lGHt^q3M-j=0.o3Cv[;=xgx%E!Wh
...
~~~

The HTTP body above contain server-produced metadata, but all client-generated
metadata is encrypted and included in the note body (as a 'secondary header').
This means that, if we were to look at an (imaginary) plain-text version of the
note it would look something like this:

~~~http
ID: Y-H55aCXeQOP
Synced: 1795705723135
Key: =](_k])`^B{/[;.3]d}D~=^M9D*gwoyUJPG+Np*R~kV9:...

Created: 1795705562144
Updated: 1795705918161

And this is the main text of the note.
~~~

The client should, after decrypting, extract the note metadata from the
secondary headers (down to the first blank line). Everything after the second
blank line is the body of the note.


# Some Abbreviations

Some common abbreviations (I detest unnecessary abbreviations, so I don't use
them here, but you might see them elsewhere).

+ **DEK** -- Data Encryption Key (a key for encrypting data).
+ **HKDF** -- HMAC-based Key Derivation Function. (RFC 5869) A function for
  turning one strong secret into any number of independent keys.
+ **KDF** -- Key Derivation Function. Turns an input secret into one or more
  cryptographic keys (HKDF is a KDF).
+ **KEK** -- Key Encryption Key (a key for encrypting other keys).
+ **MK** -- Master Key.

-------------------------------------------------------------------------------

<!--EOF-->
