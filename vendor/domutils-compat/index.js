export * from "domutils-upstream";

export function isTag(node) {
  return node.type === "tag" || node.type === "script" || node.type === "style";
}

export function isCDATA(node) {
  return node.type === "cdata";
}

export function isText(node) {
  return node.type === "text";
}

export function isComment(node) {
  return node.type === "comment";
}

export function isDocument(node) {
  return node.type === "root";
}

export function hasChildren(node) {
  return Object.prototype.hasOwnProperty.call(node, "children");
}

export function findOneChild(test, nodes) {
  return nodes.find(test);
}
