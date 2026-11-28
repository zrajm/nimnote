<!--
Favicon: ../www/baremark.svg
License: <a href="https://gnu.org/licenses/gpl-2.0.html">GNU General Public License, version 2</a>.
Author: Zrajm
Created: 2026-11-28 00:33:59 +01:00
Updated: 2026-11-28 00:49:34 +01:00
-->

# Blob Storage

**Status:** UNIMPLEMENTED.

> This is a description of a possible server-side format for storing notes.
> (This is used by [Note Encryption](./encryption.html)).

-------------------------------------------------------------------------------

# File Format

Should use HTTP-style headers, and store them directly in the files. 'ID' and
'Synced' properties (needed by the server) are in the HTTP header of the
response, and properties managed by the client is set after a 'secondary
header' (separated from the primary one by a blank line, so that HTTP will
consider it part of the body), after another blank line comes the main content
of the note. For example:

~~~http
ID: Y-H55aCXeQOP
Synced: 1795705723135

Created: 1795705562144
Updated: 1795705918161

And this is the main text of the note.
~~~

This way, the client can store whatever it likes with minimal overhead, and
binary data is no problem. In a future stage, when using encryption, the
HTTP body (including the secondary headers) can be encrypted, leaving the
stored files looking something along these lines ('Note-Key' is the key used
to decrypt the note, the note key itself is encrypted with the Master Key).

~~~http
ID: Y-H55aCXeQOP
Synced: 1795705723135
Note-Key: =](_k])`^B{/[;.3]d}D~=^M9D*gwoyUJPG+Np*R~kV9:...

8`dz[C&|}s"]rT|ZWs"28{d(-kPIFq>8x?@hy\nZ6`^{M)XG!%$ME/~|M=,*
bsEQ_abbKZ~ER]2hc4q>:Otn-7]LJI`%EJk?tgww(oN<_l+t+:k,;mRKNQ<n
p!GT]6}Ob\"^|Uiqt#)\udjTvD*p;?V~lGHt^q3M-j=0.o3Cv[;=xgx%E!Wh
...
~~~

The above will also facilitate adding an 'Etag' header.

-------------------------------------------------------------------------------

<!--EOF-->
