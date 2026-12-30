import { readFileSync } from "node:fs";
import { parse } from "postcss";
import { expect, it } from "vitest";

it("R9g keeps production rules free of duplicate declarations and flagged CSS", () => {
  const css = parse(readFileSync("styles.css", "utf8"));
  const findings: string[] = [];
  css.walkRules(rule => {
    const seen = new Set<string>();
    if (rule.selector.includes(":has(")) findings.push(rule.selector);
    for (const node of rule.nodes) {
      if (node.type !== "decl") continue;
      if (seen.has(node.prop) || ["clip-path", "text-indent", "scrollbar-width"].includes(node.prop))
        findings.push(rule.selector + " " + node.prop);
      seen.add(node.prop);
    }
  });
  expect(findings).toEqual([]);
});
