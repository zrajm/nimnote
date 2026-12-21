// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// Make <aside> element horizontally resizable. On hover, displays a hilite
// zone along the right edge. This zone may be grabbed to resize the menu.
//
// This invisibly extends <aside> to the right with an :after element. When
// mousepointer is inside this area (<aside> + its rightward extension), a
// manual check is done and if in the hilite zone, then that lights up and
// dragging is allowed.
//
// BUG: This overlaps the scrollbar, fully or partially (depending on your
// DRAGZONE_WIDTH). Scrollwheel or touchpad scrolling works fine though.

import { $aside, $body, $doc, css } from './shared.js'

const DRAGZONE_WIDTH = 8                       // in pixels

/** Functions ****************************************************************/

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function inDragZone(pointerX) {
  const rightEdge = $aside.getBoundingClientRect().right
  return pointerX >= rightEdge - (DRAGZONE_WIDTH / 2)
}

// On pointer move in note menu, turn on hilite when pointer enters hilite
// area, turn off if hilite if outside it.
function handlePointermove({ clientX }) {
  const x = $aside.classList.toggle('hover', inDragZone(clientX))
}

// Turn off hilite when exiting hover.
function handlePointerleave() {
  $aside.classList.remove('hover')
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
      clamp(startW + event.clientX - startX, 0, window.innerWidth) + 'px'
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

$aside.addEventListener('pointermove', handlePointermove)
$aside.addEventListener('pointerleave', handlePointerleave)
$aside.addEventListener('pointerdown', handleMenuPointerdown)

css(`
aside {
  position: relative;
  &:after {
    position: absolute; content: ''; z-index: 1;
    inset: 0 -${DRAGZONE_WIDTH / 2}px 0 auto;
    width: ${DRAGZONE_WIDTH}px;
    cursor: ew-resize;
  }
  &.hover:after, &.resizing:after {
    background: var(--acc1-bg);
  }
}`)

//EOF
