<!--
Favicon: ../www/nimnote.svg
License: <a href="https://gnu.org/licenses/gpl-2.0.html">GNU General Public License, version 2</a>.
Author: Zrajm
Created: 2026-12-02 10:31:02 +01:00
-->

# Real-Time Synchronization

**Status:** UNIMPLEMENTED.

> When the client is online and is able to talk to the server, it automatically
> receive all changes and updates the local notes accordingly. Note conflicts
> are currently not resolved, so, to protect your local changes, if a conflict
> is detected, that note *will not be updated any more.*

<toc heading=Contents class=toc>

-------------------------------------------------------------------------------


## Client-Side Code

~~~javascript
const evtSource = new EventSource("./api/event")
evtSource.onmessage = event => {
  console.log("New update from server:", event.data)
}
evtSource.onerror = err => {
  console.error("EventSource failed:", err)
}
~~~


## Server-Side Code

Below code outputs a counter, one number each second.

~~~perl
#!/usr/bin/perl
use strict;
use warnings;

# Turn off Perl's output buffering
$| = 1;

print "Content-Type: text/event-stream\n";
print "Cache-Control: no-cache\n";
print "X-Accel-Buffering: no\n";   # tells nginx not to buffer
print "\n";

my $i = 0;
while (1) {
    $i++;
    print "data: $i\n\n";
    sleep 1;
}
~~~


## Web Server Config

The `event` API uses Server-Side Events (SSE), which means that streaming and
non-buffering must be enabled for this script in the web server.

For Lighttpd it can look like this:

~~~~lighttpd.conf
# For Server-Sent Events (SSE) endpoint: Stream the response
# instead of buffering. (Requires lighttpd >= 1.4.46. '2' means
# minimal buffering, which blocks the backend if the client isn't
# keeping up).
$HTTP["url"] =~ "/api/event$" {
    server.stream-response-body = 2
}
~~~~

-------------------------------------------------------------------------------

<!--EOF-->
