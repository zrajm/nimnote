// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2026 by zrajm. License: GPLv2.
//
// This turns markdown into DOM nodes and then traverse those nodes to curlify
// quotes (curlification is easier in the DOM, since that avoids trampling on
// the HTML tags themselves).

// Baremark + addons.
import './baremark/baremark.js'
import './baremark/addon/table.js'
import './baremark/addon/sup.js'
import './baremark/addon/autolink.js'
import './baremark/addon/id.js'
import './baremark/addon/meta.js'
import './baremark/addon/toc.js'
import { quotecurl } from './quotecurl/quotecurl.mjs'
import { html } from './shared.js'

/** Functions ****************************************************************/

// Process text in given DOM nodes. Return array of DOM nodes.
const SKIP_REGEX = /^(CODE|KBD|PRE|SAMP|SCRIPT|STYLE|svg|TEXTAREA|TT)$/
function modifyTextNodes(func, nodes = []) {
  for (const node of nodes) {
    switch (node.nodeType) {
      case Node.TEXT_NODE   : func(node); continue
      case Node.ELEMENT_NODE: if (SKIP_REGEX.test(node.tagName)) { continue }
    }
    modifyTextNodes(func, node.childNodes)
  }
  return nodes
}

// HTMLify markdown, curify quotes. Return array of DOM nodes.
// If <caret> is given, insert a '<span caret></span>' there.
export default function htmlifyMarkdown(markdown = '', caret = null) {
  if (markdown.trim() === '') { return html('') }
  if (caret != null) {
    markdown = markdown.slice(0, caret) + '\b' + markdown.slice(caret)
  }
  return modifyTextNodes(
    node => node.data = quotecurl(node.data),
    html(baremark(markdown).replace(/[\b]/, '<span caret></span>')))
}

//EOF
