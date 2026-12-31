// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Note menu (optional module). This handles showing and updating of the note
// menu. If module isn't imported, everything else should work just fine.
//
// The <aside> element is horizontally resizable. On hover, displays a hilite
// zone along the right edge. This zone may be grabbed to resize the menu.
//
// This invisibly extends <aside> to the right with an :after element. When
// mousepointer is inside this area (<aside> + its rightward extension), a
// manual check is done and if in the hilite zone, then that lights up and
// dragging is allowed.
//
// BUG: This overlaps the scrollbar, fully or partially (depending on your
// DRAGZONE_WIDTH). Scrollwheel or touchpad scrolling works fine though.

import {
  $body, $doc, $main, css, getMenuItem, hasQualifierKey, getLinkNoteId, html,
  isMobile,
} from './shared.js'
import { loadPane } from './pane-base.js'
import localNotes from './localnotes.js'

const DRAGZONE_WIDTH = 8                       // in pixels
const MENU_WIDTH = 300                         // default & reopening width
const OPEN_WIDTH = isMobile ? '100%' : `${MENU_WIDTH}px`

// Regex matching heading + 1st paragraph of note (skipping metadata preamble).
const HEADING_REGEX = RegExp(
  '^_(?:C|H)?(_P)(\n_P)?(?:\n|$)'.replace(/[_PCH]/g, x => ({
    C: /(?:<!--[^]*?-->)+/,                    // HTML comments
    H: /(?:[a-z0-9.-]+:.*(?:\n[ \t].*)*\n)+\n/,// HTTP header-like
    P: /(?:.*(?:\n|$))+?/,                     // paragraph
    _: /\s*(?=\S)/,                            // pre-paragraph space
  }[x].source)), 'i')

const [$aside] = html('<aside><nav tabindex="-1"></nav></aside>')
const $nav = $aside.querySelector('nav')
const [$toggle] = html(
`<button class="sidebar-toggle" title="Toggle menu">
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
    stroke="#888" stroke-width="2.5">
    <rect x="1" y="3" width="22" height="18" rx="5" ry="5"/><path d="M16 4v16"/>
  </svg></button>`)

/** Functions ****************************************************************/

function dateStr(epochMs) {
  if (epochMs == null) { return null }
  const x = new Intl.DateTimeFormat('en-US', {
    hour12: false, timeZoneName: 'longOffset',
    year: 'numeric',  month: '2-digit',    day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(epochMs))
    .reduce((a, { type, value }) => (a[type] = value, a), {})

  // timeZoneName is 'GMT+02:00' or 'GMT' for UTC.
  return `${x.year}-${x.month}-${x.day} `
    + `${x.hour}:${x.minute}:${x.second} `
    + x.timeZoneName.replace(/^GMT(.*)$/, (_, x) => x || '+00:00')
}

// Return heading + first line of content from Markdown text.
function getNoteHeading(text = '') {
  const [_, firstLine = '', secondLine = ''] = text.match(HEADING_REGEX) ?? []
  return [firstLine, secondLine]
    .map(x => x.trim().replace(/^#+ */, '').replace(/\s+/, ' '))
}

function insertSorted($parent, $elem) {
  const sortby   = Number($elem.dataset.sortby)
  const href     = $elem.getAttribute('href')
  const children = $parent.children
  let lo = 0
  let hi = children.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const $child      = children[mid]
    const childSortby = Number($child.dataset.sortby)
    const childHref   = $child.getAttribute('href')
    if (sortby > childSortby || (sortby === childSortby && href < childHref)) {
      hi = mid
    } else {
      lo = mid + 1
    }
  }
  // Insert (or move) element into place.
  $parent.insertBefore($elem, children[lo] ?? null)
}

function titleStr(note) {
  return [
    `Note ID:\t${note.id ?? 'N/A'}`,
    `Updated:\t${dateStr(note.updated) ?? 'N/A'}`,
    `Created:\t${dateStr(note.created) ?? 'N/A'}`,
    `Synced:\t${dateStr(note.synced)   ?? 'N/A'}`,
  ].join('\n')
}

// Add an individual menu item (inserting it in the correct place).
function updateNoteMenuItem(note) {
  let $item = getMenuItem(note.id)
  if (note.deleted) {                          // note tombstone
    $item?.remove()                            //   remove from menu (if there)
    return
  }
  // Create (or update) menu item data.
  $item ??= html(`<a href="?id=${note.id}">`)[0]
  $item.dataset.sortby = note.updated          // sort-by = updated time
  $item.title = titleStr(note)                 // mouseover text
  const [$head, $br, $text] = html('<strong></strong><br><small></small>')
  const [head, text] = getNoteHeading(note.text)
  $head.textContent = head
  $text.textContent = text
  $item.replaceChildren($head, $br, $text)
  insertSorted($nav, $item)                    // insert (or move) in menu
}

// Populate note menu with all the local notes.
async function populateNoteMenu() {
  try {
    await Promise.allSettled(Array.from(
      await localNotes.list(),
      id => localNotes.get(id).then(updateNoteMenuItem),
    ))
  } catch (cause) {
    throw Error("Client error: Can't show menu", { cause })
  }
}

// Load a note into the active pane.
function handleNoteMenuClick(event) {
  const $link = event.target.closest('a[href]')
  if (!$link || hasQualifierKey(event)) { return }
  event.preventDefault()
  loadPane(getLinkNoteId($link))
}

// Add vertical scroll fade to note menu.
// (This disables the scroll fade when reaching start/end of menu.)
function trackScroll($el) {
  function update() {
    $el.classList.toggle('top', $el.scrollTop <= 0)
    $el.classList.toggle(
      'bottom', $el.scrollTop + $el.clientHeight >= $el.scrollHeight - 1)
  }
  const ro = new ResizeObserver(update)
  function observeChildren() {
    ro.disconnect()
    ro.observe($el)
    for (const child of $el.children) { ro.observe(child) }
    update()
  }
  $el.addEventListener('scroll', update, { passive: true })
  new MutationObserver(observeChildren).observe($el, { childList: true })
  observeChildren()
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function inDragZone(pointerX) {
  const leftEdge = $aside.getBoundingClientRect().left
  return pointerX <= leftEdge + (DRAGZONE_WIDTH / 2)
}

// On pointer move in note menu, turn on hilite when pointer enters hilite
// area, turn off if hilite if outside it.
function handlePointermove({ clientX }) {
  $aside.classList.toggle('hover', inDragZone(clientX))
}

// Turn off hilite when exiting hover.
function handlePointerleave() {
  $aside.classList.remove('hover')
}

function isClosed() {
  return $aside.offsetWidth === 0
}

function handleToggleClick() {
  $aside.style.width = isClosed() ? OPEN_WIDTH : '0px'
  if (isMobile) { $doc.activeElement?.blur() } // hide on-screen keyboard
}

// Called on any width change (button or dragging).
function handleMenuResize() {
  $aside.classList.toggle('closed', isClosed())
}

// Dragging.
function handleMenuPointerdown(event) {
  if (!inDragZone(event.clientX)) { return }
  event.preventDefault()
  $aside.classList.add('resizing')
  $body.style.userSelect = 'none'
  const startX = event.clientX
  const startW = $aside.offsetWidth
  function move(event) {
    $aside.style.width =
      clamp(startW - (event.clientX - startX), 0, window.innerWidth) + 'px'
  }
  function up() {
    $doc.removeEventListener('pointermove', move)
    $doc.removeEventListener('pointerup', up)
    $body.style.userSelect = ''
    $aside.classList.remove('resizing')
  }
  $doc.addEventListener('pointermove', move)
  $doc.addEventListener('pointerup', up)
}

/** Main *********************************************************************/

$main.after($aside)
$aside.after($toggle)

$nav.addEventListener('click', handleNoteMenuClick)
trackScroll($nav)
if (isMobile) {
  document.addEventListener('click', e => {    // note or 'new note' tapped
    if (e.target.closest('.fab, nav a[href]')) { $aside.style.width = '0px' }
  }, true)
  if (getLinkNoteId(location)) { $aside.style.width = '0px' }
} else {                                       // menu resizing
  $aside.addEventListener('pointermove', handlePointermove)
  $aside.addEventListener('pointerleave', handlePointerleave)
  $aside.addEventListener('pointerdown', handleMenuPointerdown)
}
$toggle.addEventListener('mousedown', e => e.preventDefault())
$toggle.addEventListener('click', handleToggleClick)
new ResizeObserver(handleMenuResize).observe($aside)

localNotes.onChange(note => updateNoteMenuItem(note))
populateNoteMenu()

css(`
.sidebar-toggle {
  position: fixed; top: 0; right: 0; z-index: 3;
  width: 40px; height: 2lh; padding: 0;        /* search field height */
  font: inherit;
  display: flex;
  & svg { margin: auto; }
  border: 1px solid #0000;
  color: inherit; background: none;
  &:hover { box-shadow: inset 0 0 0 9999px #8882 }
}
aside:not(.closed) + button.sidebar-toggle { border-bottom-color: #8882 }
${isMobile ? 'aside:after { display: none }' : ''}
aside {
  width: ${OPEN_WIDTH};
  min-width: 0;
  position: relative;
  &:after {
    position: absolute; content: ''; z-index: 1;
    inset: 0 auto 0 -${DRAGZONE_WIDTH / 2}px;
    width: ${DRAGZONE_WIDTH}px;
    cursor: ew-resize;
  }
  &.closed {
    &:after { left: -${DRAGZONE_WIDTH}px } /* keep handle on screen */
    & > nav { visibility: hidden }
  }
  &.hover:after, &.resizing:after {
    background: var(--acc1-bg);
  }
  & > nav {
    /* 1px 'border' on the left side */
    background: linear-gradient(#8882, #8882) left / 1px 100% no-repeat,
                var(--menu-bg);
    height: 100%;
    max-height: 100%;
    overflow: hidden scroll;
    &.top::before, &.bottom::after { opacity: 0 }
    &::before, &::after {
      content: '';
      position: sticky;
      display: block;
      height: 3lh;
      pointer-events: none;
      transition: opacity .15s;
      z-index: 1;
    }
    &::before { /* top scroll-fade */
      inset: 0 0 auto; margin: 0 0 -3lh;
      background: linear-gradient(var(--menu-bg), #0000);
    }
    &::after { /* bottom scroll-fade */
      inset: auto 0 0; margin: -3lh 0 0;
      background: linear-gradient(#0000, var(--menu-bg));
    }
    & > :not([hidden]) {
      display: block;
      padding: .25rem .5rem;
      border: solid #8882; border-width: 0 0 1px 1px;
      min-height: 2lh;
      text-decoration: none;
      color: currentColor;
      white-space: nowrap;
      overflow: hidden;
      &:hover { box-shadow: inset 0 0 0 9999px #8882 }
      & > small { opacity: .5; font-size: 95% }
      & > strong { font-weight: normal }
      & > strong:empty:before,
      &:empty:before { content: '(empty)'; opacity: .5 }
      &[href] { /* right overflow-fade */
        position: relative;
        &:before {
          position: absolute;
          z-index: 1;
          content: '';
          inset: 0 0 0 auto;
          width: calc(2lh + .5rem);
          background: linear-gradient(to right,
            #0000, var(--menu-bg) calc(100% - .5rem), var(--menu-bg));
          pointer-events: none;
        }
      }
    }
  }
}`)

//EOF
