<!--
Author: Zrajm
Favicon: ../www/baremark.svg
License: <a href="https://gnu.org/licenses/gpl-2.0.html">GNU General Public License, version 2</a>.
Created: 2026-11-20
-->

# File Locking (Claude Session)

**Status:** UNIMPLEMENTED.

<toc>

-------------------------------------------------------------------------------

+ Locking should have a timeout (after which an error is returned).
+ Write operations should only lock the note being modified.
+ Read operations should never lock each other (but should lock writes).
+ Listing should lock all notes from writing for the duration (so that the
  returned timestamp of the last modified note cannot be clobbered).


## Basic Locking Schema

> Perl, Linux, Ext4.
>
> There's a directory containing files (each file containing a single
> number/counter), and a perl program with three following functions:
>
> ~~~
> show DIR FILE
> create DIR FILE -- create new FILE, set to zero
> inc DIR FILE -- increment counter in FILE by one
> list DIR -- list all counters and their values "FILE: VALUE\n"
> ~~~
>
> Now, how write file locking?
>
> `show` and `list` should be able to run concurrently, but if a file is being
> written to, wait for that write to finish before showing the result.
>
> Multiple `inc`:s to same file should be serialized.
>
> `list` should wait for any `create`s to finish, and (presumably as it reads)
> wait for any writes to finish -- no new `inc`s or `create`s may start writing
> while it it's listing the directory.
>
> Is it's possible? What is the file locking schema?

Yes, it's possible with `flock` on a separate lock file plus one lock per counter file.

**Scheme** (lock order is always dirlock, then file, so no deadlocks):

| op       | `DIR/.lock` | counter file         |
|----------|-------------|----------------------|
| `show`   | none        | `LOCK_SH`            |
| `inc`    | `LOCK_SH`   | `LOCK_EX`            |
| `create` | `LOCK_SH`   | none (atomic `link`) |
| `list`   | `LOCK_EX`   | none                 |

- **Dirlock:** `inc` and `create` hold it shared, so they run concurrently with
  each other. `list` takes it exclusive, so it waits for in-flight writers and
  blocks new ones until it finishes.
- **Per-file lock:** `inc` takes it exclusive, which serialises incs on the
  same file. `show` takes it shared, so it waits for an in-progress write.
- **list:** it needs no per-file locks, because writers are excluded.
- **create:** write `0\n` to a temp file, then `link(tmp, FILE)`. The link is
  atomic and fails if FILE exists, so nobody ever sees an empty file and two
  concurrent creates can't both succeed.
- **inc:** it must update in place (open without `O_CREAT`, read, seek,
  truncate, write). Don't use rename-on-write, because the rename replaces the
  inode and the `flock` on the old one becomes useless.

```perl
use Fcntl qw(:flock O_RDWR);

sub dirlock {
    my ($d, $m) = @_;
    open my $l, '>>', "$d/.lock" or die;
    flock($l, $m) or die;
    return $l;
}

sub show {
    my ($d, $f) = @_;
    open my $fh, '<', "$d/$f" or die "$f: $!";
    flock($fh, LOCK_SH);
    my $v = <$fh>; print $v;
}

sub create {
    my ($d, $f) = @_;
    my $l = dirlock($d, LOCK_SH);
    my $tmp = "$d/.tmp.$$";
    open my $t, '>', $tmp or die; print $t "0\n"; close $t or die;
    link($tmp, "$d/$f") or do { unlink $tmp; die "$f: $!" };
    unlink $tmp;
}

sub inc {
    my ($d,$f) = @_;
    my $l = dirlock($d,LOCK_SH);
    sysopen(my $fh,"$d/$f",O_RDWR) or die "$f: $!";
    flock($fh,LOCK_EX);
    my $v = <$fh>; chomp $v; $v++;
    seek($fh,0,0); truncate($fh,0); print $fh "$v\n";
    close $fh or die;          # flushes, then unlocks
}

sub list {
    my $d = shift;
    my $l = dirlock($d,LOCK_EX);
    opendir my $dh,$d or die;
    for my $f (sort grep { !/^\./ } readdir $dh) {
        open my $fh,'<',"$d/$f" or next;
        my $v = <$fh>; chomp $v; print "$f: $v\n";
    }
}
```

**Caveats:**

- Concurrent `list`s serialise with each other, since `flock` only has shared
  and exclusive modes. If that matters, add a second lock file where lists take
  it shared and writers' `LOCK_SH` on `.lock` is replaced by a brief exclusive
  grab.
- `flock` is fine on local ext4, but not reliable over NFS.
- All programs must use the same scheme, since `flock` is only advisory.

-------------------------------------------------------------------------------


## Simultaneous Listing of Notes

osuhous

osuhous

>> Concurrent lists serialise with each other, since flock only has shared and
>> exclusive modes. If that matters, add a second lock file where lists take it
>> shared and writers' LOCK_SH on .lock is replaced by a brief exclusive grab.
>
> -- Gimme a version where multiple lists may run concurrently. (Make minimal
> adjustments to the above code.)

Yes. Use two lock files: `.gate` and `.wlock`.

- **Writers (`inc`, `create`):** take `.gate` exclusive, take `.wlock` shared,
  then release `.gate` right away. They keep `.wlock` shared until they finish.
  Writers still run concurrently with each other.
- **list:** takes `.gate` shared and holds it for the whole listing. It then
  grabs `.wlock` exclusive and releases it at once, just to wait for in-flight
  writers. Several lists can hold `.gate` shared at the same time.
- **Blocking:** while any list holds `.gate`, new writers block at the gate.
  Writers already past the gate are waited for by `list`'s brief `.wlock` grab.
- **Lock order:** `.gate`, then `.wlock`, then the file lock. This is still
  deadlock-free.

Only the helper, `create`, `inc` and `list` change. `show` is unchanged.

```perl
sub lk {
    my ($p,$m) = @_;
    open my $l,'>>',$p or die;
    flock($l,$m) or die;
    return $l;
}

# register as a writer; returns handle to hold until done
sub wlock {
    my $d = shift;
    my $g = lk("$d/.gate",LOCK_EX);    # released when $g goes out of scope
    return lk("$d/.wlock",LOCK_SH);
}

sub create {
    my ($d,$f) = @_;
    my $l = wlock($d);                 # was dirlock($d,LOCK_SH)
    # ... rest unchanged
}

sub inc {
    my ($d,$f) = @_;
    my $l = wlock($d);                 # was dirlock($d,LOCK_SH)
    # ... rest unchanged
}

sub list {
    my $d = shift;
    my $g = lk("$d/.gate",LOCK_SH);    # holds off new writers
    { my $w = lk("$d/.wlock",LOCK_EX); }   # wait for in-flight writers, release immediately
    opendir my $dh,$d or die;
    for my $f (sort grep { !/^\./ } readdir $dh) {
        open my $fh,'<',"$d/$f" or next;
        my $v = <$fh>; chomp $v; print "$f: $v\n";
    }
}
```

Caveat: a steady stream of lists can starve writers, because writers wait for
all lists to release `.gate`.

-------------------------------------------------------------------------------


## Lock Timeouts

> Add timeouts to the locks -- I.e. if a lock fails, abort after a five seconds
> with a `die("list/create/etc timeout"))`.
>
> Again, make minimal changes.

Use `alarm` around each `flock` via one helper. A blocked `flock` is
interrupted by the signal handler's `die`. Every `flock` call goes through
`tflock`, and `lk` and `wlock` take an extra `$what` argument for the error
message.

```perl
use Fcntl qw(:flock O_RDWR);

sub tflock {
    my ($fh,$m,$what) = @_;
    local $SIG{ALRM} = sub { die "$what timeout" };
    alarm 5;
    my $ok = flock($fh,$m);
    alarm 0;
    $ok or die "$what: flock: $!";
}

sub lk { 
    my ($p,$m,$what) = @_;
    open my $l,'>>',$p or die;
    tflock($l,$m,$what);
    return $l;
}

sub wlock {
    my ($d,$what) = @_;
    my $g = lk("$d/.gate",LOCK_EX,$what);
    return lk("$d/.wlock",LOCK_SH,$what);
}

sub show {
    my ($d,$f) = @_;
    open my $fh,'<',"$d/$f" or die "$f: $!";
    tflock($fh,LOCK_SH,"show");
    my $v = <$fh>; print $v;
}

sub create {
    my ($d,$f) = @_;
    my $l = wlock($d,"create");
    my $tmp = "$d/.tmp.$$";
    open my $t,'>',$tmp or die; print $t "0\n"; close $t or die;
    link($tmp,"$d/$f") or do { unlink $tmp; die "$f: $!" };
    unlink $tmp;
}

sub inc {
    my ($d,$f) = @_;
    my $l = wlock($d,"inc");
    sysopen(my $fh,"$d/$f",O_RDWR) or die "$f: $!";
    tflock($fh,LOCK_EX,"inc");
    my $v = <$fh>; chomp $v; $v++;
    seek($fh,0,0); truncate($fh,0); print $fh "$v\n";
    close $fh or die;
}

sub list {
    my $d = shift;
    my $g = lk("$d/.gate",LOCK_SH,"list");
    { my $w = lk("$d/.wlock",LOCK_EX,"list"); }
    opendir my $dh,$d or die;
    for my $f (sort grep { !/^\./ } readdir $dh) {
        open my $fh,'<',"$d/$f" or next;
        my $v = <$fh>; chomp $v; print "$f: $v\n";
    }
}
```

- **Per-lock timeout:** each lock acquisition gets its own 5 seconds, so an
  `inc` waiting on both the gate and the file lock could take up to about 15
  seconds in the worst case. For a single 5-second budget per operation, set
  `alarm 5` once at the top of each function instead.
- **Cleanup:** when a timeout dies, the lock handles are closed as the stack
  unwinds, so any locks already taken are released. A `create` that dies before
  `link` can leave a stale `.tmp.$$` file, but it is ignored by `list` and
  overwritten if the PID is reused.

-------------------------------------------------------------------------------


## Atomic File Updates

> I don't want seeks in the code! file updates should always be atomic (inc
> should use tempfile and rename). Drop tests for now, let's fix atomic file
> updates first.
>
> What do you suggest? Describe and gimme full code again, with the minimal
> changes required for atomic file updates.

Lock a separate per-counter lock file instead of the counter itself. `rename`
replaces the counter's inode, so an `flock` on the counter would be useless.
The lock file's inode never changes.

- **Lock file:** `DIR/.FILE.lock`. The leading dot means `list` already ignores
  it.
- **create:** creates the lock file first, then `link`s the counter. A lock
  file therefore exists whenever its counter does.
- **inc:** takes `LOCK_EX` on the lock file, reads the counter, writes
  `.tmp.$$`, then `rename`s it over the counter. There is no `seek` or
  `truncate`.
- **show:** takes `LOCK_SH` on the lock file, so it still waits for an
  in-progress inc. Because of the atomic rename it always sees a complete
  value.
- **list:** unchanged. It holds off writers via the gate, so it needs no
  per-file locks.
- **Lock order:** `.gate`, then `.wlock`, then the per-file lock, as before.

```perl
use Fcntl qw(:flock);

our $TIMEOUT = 5;

sub tflock {
    my ($fh,$m,$what) = @_;
    local $SIG{ALRM} = sub { die "$what timeout" };
    alarm $TIMEOUT;
    my $ok = flock($fh,$m);
    alarm 0;
    $ok or die "$what: flock: $!";
}

sub lk {
    my ($p,$m,$what) = @_;
    open my $l,'>>',$p or die;
    tflock($l,$m,$what);
    return $l;
}

# per-counter lock; file must already exist (made by create)
sub flk {
    my ($d,$f,$m,$what) = @_;
    open my $l,'<',"$d/.$f.lock" or die "$f: $!";
    tflock($l,$m,$what);
    return $l;
}

sub wlock {
    my ($d,$what) = @_;
    my $g = lk("$d/.gate",LOCK_EX,$what);
    return lk("$d/.wlock",LOCK_SH,$what);
}

sub show {
    my ($d,$f) = @_;
    my $l = flk($d,$f,LOCK_SH,"show");
    open my $fh,'<',"$d/$f" or die "$f: $!";
    my $v = <$fh>; print $v;
}

sub create {
    my ($d,$f) = @_;
    my $l = wlock($d,"create");
    open my $lf,'>>',"$d/.$f.lock" or die "$f: $!"; close $lf;
    my $tmp = "$d/.tmp.$$";
    open my $t,'>',$tmp or die; print $t "0\n"; close $t or die;
    link($tmp,"$d/$f") or do { unlink $tmp; die "$f: $!" };
    unlink $tmp;
}

sub inc {
    my ($d,$f) = @_;
    my $l = wlock($d,"inc");
    my $fl = flk($d,$f,LOCK_EX,"inc");
    open my $fh,'<',"$d/$f" or die "$f: $!";
    my $v = <$fh>; chomp $v; $v++;
    close $fh;
    my $tmp = "$d/.tmp.$$";
    open my $t,'>',$tmp or die; print $t "$v\n"; close $t or die;
    rename($tmp,"$d/$f") or do { unlink $tmp; die "$f: $!" };
}

sub list {
    my $d = shift;
    my $g = lk("$d/.gate",LOCK_SH,"list");
    { my $w = lk("$d/.wlock",LOCK_EX,"list"); }
    opendir my $dh,$d or die;
    for my $f (sort grep { !/^\./ } readdir $dh) {
        open my $fh,'<',"$d/$f" or next;
        my $v = <$fh>; chomp $v; print "$f: $v\n";
    }
}
```

Notes:

- **Lock files persist:** there is no delete operation, so there is nothing to
  clean up. If you ever add one, delete the counter and its lock file under
  `.gate` exclusive.
- **Crash durability:** for crash-safety add `$t->flush; $t->sync`
  (`IO::Handle`) before the `close`. Atomicity against concurrent readers
  doesn't need it.
- **Testing consequence:** FIFOs as counter files no longer block anything,
  because the lock is now on the lock file. To hold an op, make `.FILE.lock` a
  FIFO-free regular file and take its lock from the test, or hook the code. I'd
  revisit the test design once you're happy with this.

-------------------------------------------------------------------------------


## Testing

> Can you create tests for all permutations of these functions running? what
> are the combinations? -- And how would you deliberately make sure one is
> blocking another for test purposes?

-------------------------------------------------------------------------------

<!--EOF-->
