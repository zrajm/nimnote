<!--
Author: Zrajm
Favicon: ../www/nimnote.svg
License: <a href="https://gnu.org/licenses/gpl-2.0.html">GNU General Public License, version 2</a>.
Created: 2026-11-23 10:46:45 +01:00
Updated: 2026-12-25 22:43:36 +01:00
Title: Note Locking
-->

**Status:** IMPLEMENTED.

> A single (per-user) lock is used. Read locks are shared (so simultaneous
> reads are allowed), while individual write locks are exclusive. This means
> that any number of reads or listings of notes are allowed at the same time,
> but that a write will have to wait until all reads finish, and no read is
> allowed to start during a write.
>
> A more complex locking scheme was considered but ultimately rejected. (See
> below)

<toc heading=Contents class=toc>

-------------------------------------------------------------------------------


# Rationale

The original goal was that:

+ Locking should have a timeout (after which an error is returned).
+ Write operations should only lock the note being modified.
+ Read operations should never lock each other (but should lock writes).
+ Listing should lock all notes from writing for the duration (so that the
  returned timestamp of the last modified note cannot be clobbered).

After considering the alternatives and their complexity, it was decided that
*simultaneous writes* was not important enough to warrant the added complexity.


# Current Implementation

Simple, per-user write lock.

The biggest limitation of this current implementation is that *only a single
file may be written at a time*.---Since it seems unlikely that a user would
author multiple files *at the exact same time* anyway, this was deemed
acceptable.


## File structure

This is the current user data file structure. There's only one lock file per
user, and it is a hidden file `.lock`. The file is never erased and is reused
by every session.

~~~
data/USER/
  .lock          lock file
  current/ID     live notes
  deleted/ID     note tombstones
~~~


## Logic

| Operation   | `.lock`        |
|-------------|----------------|
| List notes  | shared lock    |
| Read note   | no lock        |
| Update note | exclusive lock |

+ **Read** & **list:** waits for **updates** to finish before starting. Any
  number of simultaneous **read** and **list** operations may occur at the same
  time.
+ **Update:** waits for all other operations to finish before starting. While
  **update** is running, no other operations will start.


## Timeout

Locks have a 5 seconds timeout, after which a `503 Service Unavailable` error,
with the message 'Server busy, try again' is returned by the API.


# Rejected Proposal


+ **Pro:** Multiple notes may be written at the same time, since exclusive
  locks are on an individual note level.
+ **Con:** A (permanent) lockfile is required *for each note,* meaning that a
  separate directory of lockfiles is required.---And as the number of notes
  increase, so would he number of files in this directory.


## File structure

~~~
data/USER/
  main.lock      main lock
  locks/ID       note locks
  current/ID     live notes
  deleted/ID     note tombstones
~~~


## Logic

| Operation   | `main.lock` | `locks/ID` (note lock) |
|-------------|-------------|------------------------|
| List notes  | none        | none                   |
| Read note   | exclusive   | none                   |
| Update note | shared      | exclusive              |

-------------------------------------------------------------------------------

<!--EOF-->
