// Browser translation replaces the text nodes React created with its own elements. When React later removes or
// inserts next to such a node, the browser throws ("not a child of this node") and the whole page is lost.
// Here those two calls ignore nodes that are no longer where React left them. The typing text, the live
// numbers and the keyboard are marked translate="no", so what you type is never changed.

/** @param {object} proto normally Node.prototype */
export function makeTranslationSafe(proto) {
  const { removeChild, insertBefore } = proto
  proto.removeChild = function (child) {
    return child && child.parentNode !== this ? child : removeChild.call(this, child)
  }
  proto.insertBefore = function (node, before) {
    return insertBefore.call(this, node, before && before.parentNode !== this ? null : before)
  }
}
