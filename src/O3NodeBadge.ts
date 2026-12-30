/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Obsidian DOM helper return types are validated by runtime element creation in this small badge wrapper. */
import type { O3LinkType } from "./O3LinkType";
import { getLinkTypeBadgeIconKind, renderLinkTypeBadgeIcon, type LinkTypeBadgeIconLookup } from "./LinkTypeBadgeIcon";
import { setStyle } from "./domStyle";

import { badgeActivation, badgeIntent, type Modifiers } from "./BadgeCommands";

export type O3NodeBadgeIntent = ReturnType<typeof badgeIntent>;
export type O3NodeBadgeModifiers = Modifiers;
export const resolveO3NodeBadgeIntent = badgeIntent;

/**
 * DOM badge interaction boundary. Definition identity and semantic type stay
 * on the LinkType; this class owns only icon/label presentation and modifier
 * event capture.
 */
export class O3NodeBadge {
  private badgeElement: HTMLElement | null = null;

  constructor(
    private nodeElement: HTMLElement,
    private linkType: O3LinkType,
    private onIntent: (intent: O3NodeBadgeIntent, modifiers?: O3NodeBadgeModifiers) => void,
    private getIcon: LinkTypeBadgeIconLookup,
    private begin?: (event: PointerEvent, el: HTMLElement, click: () => void) => boolean
  ) {}

  render(label = this.linkType.key, icons?: Map<O3LinkType, HTMLElement>): HTMLElement {
    const badgeElement = this.nodeElement.createDiv();
    badgeElement.addClass("o3-node-badge");
    const iconKind = getLinkTypeBadgeIconKind(this.linkType);
    badgeElement.addClass(`o3-node-badge--${iconKind}`);
    badgeElement.dataset.o3BadgeSemantic = this.linkType.semantic;
    badgeElement.dataset.o3BadgeIcon = iconKind;
    // A render pass may contain many occurrences of one definition. Clone only
    // its presentation, never the interactive control or occurrence state.
    const icon = icons?.get(this.linkType);
    if (icon) {
      badgeElement.appendChild(icon.cloneNode(true));
    } else {
      const iconElement = badgeElement.createSpan({ cls: ["o3-node-badge-icon", `o3-node-badge-icon--${iconKind}`] });
      renderLinkTypeBadgeIcon(iconElement, iconKind, this.linkType.linkTypeIcon, this.getIcon);
      icons?.set(this.linkType, iconElement);
    }
    badgeElement.createSpan({
      cls: "o3-node-badge-label",
      text: label
    });
    this.badgeElement = badgeElement;
    setStyle(this.badgeElement, "left", "0");
    setStyle(this.badgeElement, "top", "0");
    let pointerHandled = false;
    badgeElement.addEventListener("pointerdown", event => {
      pointerHandled = false;
      const intent = badgeActivation(event);
      if (intent && this.begin?.(event, badgeElement, () => this.onIntent(intent, event))) {
        pointerHandled = true;
        event.preventDefault();
      }
    });
    this.badgeElement.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (pointerHandled) return;
      const modifiers = {
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey
      };
      const intent = badgeActivation(event);
      if (intent) this.onIntent(intent, modifiers);
    });
    badgeElement.tabIndex = 0;
    badgeElement.setAttribute("role", "button");
    badgeElement.addEventListener("keydown", event => {
      event.stopPropagation();
      const intent = badgeActivation(event);
      if (intent) this.onIntent(intent, event);
    });
    return badgeElement;
  }
}

/* eslint-enable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- Re-enable Obsidian DOM helper lint rules after this badge wrapper. */
