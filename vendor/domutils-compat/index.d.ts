export * from "domutils-upstream";

interface NodeLike {
  type: string;
}

export declare function isTag(node: NodeLike): boolean;
export declare function isCDATA(node: NodeLike): boolean;
export declare function isText(node: NodeLike): boolean;
export declare function isComment(node: NodeLike): boolean;
export declare function isDocument(node: NodeLike): boolean;
export declare function hasChildren(node: NodeLike): boolean;
export declare function findOneChild<T>(test: (node: T) => boolean, nodes: T[]): T | undefined;
