import type { O3LinkType } from "./O3LinkType";
import type { GraphLinkMutationNodeRef, GraphLinkWriteDescriptor } from "./graph-application/GraphLinkMutation";

export function getBadgeLinkWriteDescriptor(target: GraphLinkMutationNodeRef, linkType: O3LinkType, definitionId = linkType.definitionId): GraphLinkWriteDescriptor | null {
  const readProperties = linkType.properties?.filter((property) => typeof property === "string" && property.trim())
    .map((property) => property.trim()) ?? [];
  const property = linkType.writeProperty?.trim();
  if (linkType.isValid === false || !property || !readProperties.includes(property)
    || (linkType.semantic === "lens"
      && linkType.linkDiscoveryDirection !== "incoming"
      && linkType.linkDiscoveryDirection !== "outgoing")) return null;
  return Object.freeze({
    target: Object.freeze({ ...target }),
    property,
    discoveryDirection: linkType.linkDiscoveryDirection,
    readProperties: Object.freeze(readProperties),
    semantic: linkType.semantic,
    definitionId
  });
}

export function matchesBadgeLinkWriteDescriptor(write: GraphLinkWriteDescriptor, linkType: O3LinkType, definitionId = linkType.definitionId): boolean {
  const current = getBadgeLinkWriteDescriptor(write.target, linkType, definitionId);
  return current !== null && current.definitionId === write.definitionId && current.property === write.property
    && current.discoveryDirection === write.discoveryDirection && current.semantic === write.semantic
    && JSON.stringify([...(current.readProperties ?? [])].sort()) === JSON.stringify([...(write.readProperties ?? [])].sort());
}
