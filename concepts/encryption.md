<!--
Favicon: ../www/baremark.svg
License: <a href="https://gnu.org/licenses/gpl-2.0.html">GNU General Public License, version 2</a>.
Author: Zrajm
Created: 2026-11-27 17:24:52 +01:00
Updated: 2026-11-28 12:55:30 +01:00
-->

# End-to-End Encryption

**Status:** UNIMPLEMENTED.

> This design makes it so that user data is readable *only to that user.* Even
> if someone, somehow, is able to obtain a *complete dump* of all data on the
> server, that information is undecipherable without the individual passwords
> used to encrypt each note. And no password ever leaves the client.
>
> This protects the user from all snoopers, including the server owner, and any
> attackers (even the police). Feature depends on [Blob Storage](./blob.html),
> see also [Access Token Login](./login.html).

<toc heading=Contents class=toc>

-------------------------------------------------------------------------------

# Encryption-Related Data

These are the keys and other snippets of information needed for
encryption/decryption. All of these are created by the client.


## Encryption API

For the features described here to work, there must be APIs in place to provide
the client with the following information:

| API                | Value              | Encrypted                 | For            |
|--------------------|--------------------|---------------------------|----------------|
| `prelogin`         | **prelogin param** | no                        | anyone         |
| `login` / `pubkey` | **public key**     | no                        | logged-in user |
| `login`            | **private key**    | by **master key**         | own user       |
| `login`            | **master key**     | by **key-encryption key** | own user       |
| `login`            | **session token**  | no                        | own user       |






## Client-Side Data

The following pieces of data are only stored on the client.

1. **Password** (never leaves client) -- Used to generate **auth key** and
   **key-encryption key**.
2. **Key-encryption key** (never leaves client) -- Used to decrypt the **master
   key** (fetched from the server).
3. **Auth Key** (sent to server, but not stored there) -- This is the 'API
   password' it sent to the server when logging in. The server hashes it and
   compares it to a previously stored hash, then immediately throws it away.


## Server-Stored Data

All pieces of information stored on the server is encrypted in such a way that
it can only be decrypted by the client.

4. **Master key** (encrypted with **key-encryption key**) -- This is used to
   decrypt individual **note keys**. The decrypted **master key** is only kept
   in client memory, never written to `localStorage` or `indexDB` or similar.
5. **Prelogin parameters** -- These are used (together with the user's
   password) to generate the **key-encryption key** and **auth key.** These are
   fetched from server in pre-login call. (These are non-sensitive and are not
   encrypted.)
6. **Note key** (encrypted with **master key**) -- This is a data encryption
   key used to decrypt an individual note. Each note has its own **note key**.
7. **Note** (encrypted with **note key**) -- This is the actual note data (and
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


## User Login

To log in, the client needs to:

+ Ask user for **username** and **password** (and normalize these).
+ Fetch **pre-login parameters** (from `/prelogin`, using **username**).\
  (Skip this step if they are already cached).
+ Generate **root key** (from **password** & **pre-login parameters**).
+ Generate **key-encryption key** & **auth key** (from **root key**).
+ Fetch encrypted **master key**, **session token**, **public key** and
  **private key**. (from `/login`, using **username** and **auth key**).
+ Decrypt **master key** (using **key-encryption key**).
+ Discard **password**, **root key**, **auth key**, and **key-encryption key**
  (keeping the **pre-login parameters** cached for the next login).
+ Cache (the encrypted) **master key** and **private key**, and (unencrypted)
  **public key**, **session token** and **pre-login parameters** values.
+ Keep the decrypted **master key** only in memory.

The **pre-login parameters** are non-sensitive. They consists of a salt and
other parameters for the key derivation function. No password in needed to
obtain these, but in order not to make the `/prelogin` API a vector for
outsiders to find out which users exist on the system, it should return
plausible (and deterministic) values also for non-existing users.

**Session token** is used in communicating with the server. **Master key** is
used to decode stuff. The **private key** (encrypted with the **master key**)
and the **public keys** (unencrypted) are not used in this iteration, but will
be needed if note sharing is ever implemented.

I thought to hard about this, and wrote these functions:
[`login.js`](login.js).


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

The server treats `authKey` like a password, that is, it is hashed and compared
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


## Password change

+ Get new password.
+ Client generates new **pre-login parameters**.
+ Client generates new **auth key** and **key-encryption key** (using new
  password, salt and **pre-login parameters**).
+ Client re-encrypt **master key** with new **key-encryption key**.
+ Client pushes **username**, **salt**, **auth key** and encrypted **master
  key** to server.
+ Server verifies that salt and **pre-login parameters** are adequate.
+ Server stores username, salt, **pre-login parameters**, **auth key** hash
  (throwing away plaintext), and encrypted **master key**.


## Create Account

+ Get password & username.
+ Get new password.
+ Client generate new **pre-login parameters**.
+ Client generate new **auth key** and **key-encryption key** (using new
  **password**, **pre-login parameters**).
+ Create new (random) **master key**.
+ Client encrypt **master key** with **key-encryption key**.
+ Client pushes username, salt, **auth key** and (encrypted) **master key** to
  server.
+ Server verifies that **pre-login parameters** are adequate.
+ Server stores **username**, **pre-login parameters**, **auth key** hash
  (throwing away plaintext), and encrypted **master key**.


## Note Key

Each note has a random **note key** (data-encryption key) which is used to
encrypt/decrypt that note. When fetching a note, **note key** (encrypted with
the **master key**) is also returned. Using a separate **note key** to encrypt
the note (rather than just using the **master key** directly) means that the
**note key** may be shared without having to share a key *for all the notes.*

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

+ **DEK** (**Data-Encryption Key**) -- A key used for encrypting data.
+ **HKDF** (**HMAC-based Key Derivation Function**) -- (RFC 5869) A function
  for turning one strong secret into any number of independent keys.
+ **KDF** (**Key Derivation Function**) -- Turns an input secret into one or
  more cryptographic keys (HKDF is a KDF).
+ **KEK** (**Key-Encryption Key**) -- A key used for encrypting other keys.
+ **MK** (**Master Key**).

-------------------------------------------------------------------------------

<!--EOF-->
